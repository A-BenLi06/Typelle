(function () {
  "use strict";

  installWebViewCompatibility();

  var WORKSPACE_KEY = "typora-markdown-studio:v1";
  var multiWindow = /[?&]multiWindow=1(?:&|$)/.test(window.location.search) && hasNativeBridge();
  var windowMatch = multiWindow && /[?&]documentWindow=([0-9a-f]{32})(?:&|$)/.exec(window.location.search);
  var DRAFT_PREFIX = WORKSPACE_KEY + ":window:";
  var STORAGE_KEY = windowMatch ? DRAFT_PREFIX + windowMatch[1] : WORKSPACE_KEY;
  var PREFERENCES_KEY = WORKSPACE_KEY + ":preferences";
  var RECENTS_KEY = WORKSPACE_KEY + ":recent";
  var lastPreferences, lastRecents, recoveryStarted;
  var releaseInfo = window.ZenMDRelease || {};
  var PRODUCT_NAME = releaseInfo.productName || document.title;
  var PRODUCT_VERSION = releaseInfo.version || "Development";
  var PRODUCT_BUILD_DATE = releaseInfo.builtAt || "Unstamped development build";
  var PRODUCT_PACKAGE_TARGET = "Windows.Universal 10.0.10240+";
  var modalFrames = [];
  var webBackTargetSequence = 0;
  var AUTO_SAVE_DELAY = 450;
  var SOURCE_REFRESH_DELAY = 100;
  var SOURCE_REFRESH_MAX_DELAY = 400;
  var HISTORY_LIMIT = 100;
  var visualEditorCore = null;
  var visualInputPending = false;
  var visualCompositionHtml = null;
  var visualSourceProjection = null;
  var documentImageResources = Object.create(null);
  var documentImageRequests = Object.create(null);
  var diagramRenderVersions = new WeakMap();
  var sourceEditorCore = null;
  var sourceRefreshTimer = null;
  var sourceRefreshStarted = 0;
  var RECENT_LIMIT = 8;
  var DEFAULT_TITLE = "Welcome";
  var THEME_IDS = ["github", "night", "newsprint", "pixyll"];
  function normalizeStoredTheme(value) {
    var theme = String(value || "").toLowerCase();
    if (theme === "light") theme = "github";
    if (theme === "dark") theme = "night";
    return THEME_IDS.indexOf(theme) !== -1 ? theme : "github";
  }
  var exportKatexCssText = "";
  var katexRenderCache = {};
  var LEGACY_DEFAULT_TITLE_LENGTH = 19;
  var LEGACY_DEFAULT_TITLE_HASH = "1040688743";
  var LEGACY_DEFAULT_MARKDOWN_LENGTH = 1245;
  var LEGACY_DEFAULT_MARKDOWN_HASH = "-667752219";
  var DEFAULT_MARKDOWN = [
    "---",
    "title: Welcome",
    "author: " + PRODUCT_NAME,
    "tags: welcome, markdown, local",
    "---",
    "",
    "# Welcome to " + PRODUCT_NAME,
    "",
    "An independent, offline Markdown writing app for Windows. Replace this sample with your own document. Open Help > User guide for saving, images, export, and recovery.",
    "",
    "> [!NOTE] Local-first editing",
    "> Write Markdown and watch it render as you type. Right-click any block for tables, code, and layout tools, or press Ctrl+K for every command.",
    "",
    "## Quick checklist",
    "",
    "- [x] Open, edit, and preview Markdown",
    "- [x] Save Markdown or export HTML",
    "- [ ] Replace this guide with your own notes",
    "",
    "## Rich Markdown",
    "",
    "Use **bold**, _italic_, ==highlight==, `inline code`, [links](https://www.markdownguide.org/), [[Project plan]], and footnotes[^first].",
    "",
    "| Capability | Try it |",
    "| --- | --- |",
    "| Outline | Add headings and jump through the left panel |",
    "| Search | Find and replace text across the current note |",
    "| References | Define links and footnotes, then inspect them on the right |",
    "",
    "## Code and diagrams",
    "",
    "```json",
    "{",
    "  \"document\": \"Welcome\",",
    "  \"autosave\": true,",
    "  \"export\": [\"markdown\", \"html\", \"pdf\"]",
    "}",
    "```",
    "",
    "```mermaid",
    "graph TD",
    "  Draft --> Preview",
    "  Preview --> Save",
    "  Preview --> Export",
    "```",
    "",
    "$$",
    "a^2 + b^2 = c^2",
    "$$",
    "",
    "[^first]: Footnotes stay editable in source and render at the end of the document.",
  ].join("\n");

  var app = document.querySelector(".app-shell");
  var input = document.getElementById("markdownInput");
  var preview = document.getElementById("preview");
  var docTitle = document.getElementById("docTitle");
  var outlinePanel = document.getElementById("outlinePanel");
  var blocksPanel = document.getElementById("blocksPanel");
  var metaPanel = document.getElementById("metaPanel");
  var referencePanel = document.getElementById("referencePanel");
  var recentPanel = document.getElementById("recentPanel");
  var recentClearBtn = document.getElementById("recentClearBtn");
  var wordCount = document.getElementById("wordCount");
  var charCount = document.getElementById("charCount");
  var readTime = document.getElementById("readTime");
  var cursorState = document.getElementById("cursorState");
  var saveState = document.getElementById("saveState");
  var searchInput = document.getElementById("searchInput");
  var replaceInput = document.getElementById("replaceInput");
  var searchCaseToggle = document.getElementById("searchCaseToggle");
  var searchWholeWordToggle = document.getElementById("searchWholeWordToggle");
  var searchRegexToggle = document.getElementById("searchRegexToggle");
  var matchStatus = document.getElementById("matchStatus");
  var inlineToolbar = document.getElementById("inlineToolbar");
  var slashMenu = document.getElementById("slashMenu");
  var visualInlineToolbar = document.getElementById("visualInlineToolbar");
  var visualSlashMenu = document.getElementById("visualSlashMenu");
  var visualBlockToolbar = document.getElementById("visualBlockToolbar");
  var visualTableToolbar = document.getElementById("visualTableToolbar");
  var visualWikiPopover = document.getElementById("visualWikiPopover");
  var visualWikiTarget = document.getElementById("visualWikiTarget");
  var visualWikiAlias = document.getElementById("visualWikiAlias");
  var visualKbdPopover = document.getElementById("visualKbdPopover");
  var visualKbdText = document.getElementById("visualKbdText");
  var visualReferencePopover = document.getElementById("visualReferencePopover");
  var visualReferenceText = document.getElementById("visualReferenceText");
  var visualReferenceId = document.getElementById("visualReferenceId");
  var visualReferenceHref = document.getElementById("visualReferenceHref");
  var visualReferenceTitle = document.getElementById("visualReferenceTitle");
  var visualFrontmatterPopover = document.getElementById("visualFrontmatterPopover");
  var visualFrontmatterFence = document.getElementById("visualFrontmatterFence");
  var visualFrontmatterRaw = document.getElementById("visualFrontmatterRaw");
  var visualFootnotePopover = document.getElementById("visualFootnotePopover");
  var visualFootnoteLabel = document.getElementById("visualFootnoteLabel");
  var visualFootnoteText = document.getElementById("visualFootnoteText");
  var visualCalloutPopover = document.getElementById("visualCalloutPopover");
  var visualCalloutKind = document.getElementById("visualCalloutKind");
  var visualCalloutTitle = document.getElementById("visualCalloutTitle");
  var visualCalloutFold = document.getElementById("visualCalloutFold");
  var visualCalloutBody = document.getElementById("visualCalloutBody");
  var visualImagePopover = document.getElementById("visualImagePopover");
  var visualImageAlt = document.getElementById("visualImageAlt");
  var visualImageSrc = document.getElementById("visualImageSrc");
  var visualImageTitle = document.getElementById("visualImageTitle");
  var visualCodeToolbar = document.getElementById("visualCodeToolbar");
  var visualCodeLang = document.getElementById("visualCodeLang");
  var visualMathPopover = document.getElementById("visualMathPopover");
  var visualMathSource = document.getElementById("visualMathSource");
  var visualDiagramPopover = document.getElementById("visualDiagramPopover");
  var visualDiagramLang = document.getElementById("visualDiagramLang");
  var visualDiagramSource = document.getElementById("visualDiagramSource");
  var tablePicker = document.getElementById("tablePicker");
  var commandPalette = document.getElementById("commandPalette");
  var commandSearch = document.getElementById("commandSearch");
  var commandList = document.getElementById("commandList");
  var settingsModal = document.getElementById("settingsModal");
  var settingsFontSize = document.getElementById("settingsFontSize");
  var settingsFontSizeValue = document.getElementById("settingsFontSizeValue");
  var settingsLineWidth = document.getElementById("settingsLineWidth");
  var settingsLineWidthValue = document.getElementById("settingsLineWidthValue");
  var settingsSpellcheck = document.getElementById("settingsSpellcheck");
  var SIDE_PANEL_SETTINGS = { outline: "showOutline", inspector: "showInspector" };
  var settingsShowOutline = document.getElementById("settingsShowOutline");
  var settingsShowInspector = document.getElementById("settingsShowInspector");
  var settingsShowStatus = document.getElementById("settingsShowStatus");
  var settingsTypewriter = document.getElementById("settingsTypewriter");
  var settingsSourceLineNumbers = document.getElementById("settingsSourceLineNumbers");
  var settingsSyntaxSup = document.getElementById("settingsSyntaxSup");
  var settingsSyntaxSub = document.getElementById("settingsSyntaxSub");
  var settingsCodeLineNumbers = document.getElementById("settingsCodeLineNumbers");
  var settingsIndentSize = document.getElementById("settingsIndentSize");
  var settingsListMarker = document.getElementById("settingsListMarker");
  var settingsAutoPairBrackets = document.getElementById("settingsAutoPairBrackets");
  var settingsAutoPairMarkdown = document.getElementById("settingsAutoPairMarkdown");
  var settingsAlignIndent = document.getElementById("settingsAlignIndent");
  var settingsEmoji = document.getElementById("settingsEmoji");
  var settingsCopyMarkdown = document.getElementById("settingsCopyMarkdown");
  var settingsCopyLine = document.getElementById("settingsCopyLine");
  var settingsLf = document.getElementById("settingsLf");
  var settingsSpellLang = document.getElementById("settingsSpellLang");
  var settingsLaunch = document.getElementById("settingsLaunch");
  var settingsOutlineCollapse = document.getElementById("settingsOutlineCollapse");
  var settingsDefaultExt = document.getElementById("settingsDefaultExt");
  var settingsAutosaveSwitch = document.getElementById("settingsAutosaveSwitch");
  var settingsRecordHistory = document.getElementById("settingsRecordHistory");
  var draftResetBtn = document.getElementById("draftResetBtn");
  var recentClearPrefsBtn = document.getElementById("recentClearPrefsBtn");
  var settingsDropMd = document.getElementById("settingsDropMd");
  var settingsDropImport = document.getElementById("settingsDropImport");
  var settingsImgLocal = document.getElementById("settingsImgLocal");
  var settingsImgNetwork = document.getElementById("settingsImgNetwork");
  var settingsImgDotSlash = document.getElementById("settingsImgDotSlash");
  var settingsImgEscape = document.getElementById("settingsImgEscape");
  var settingsStrict = document.getElementById("settingsStrict");
  var settingsHeadingStyle = document.getElementById("settingsHeadingStyle");
  var settingsAutolink = document.getElementById("settingsAutolink");
  var settingsDiagrams = document.getElementById("settingsDiagrams");
  var settingsGfmAlerts = document.getElementById("settingsGfmAlerts");
  var settingsSmartyMode = document.getElementById("settingsSmartyMode");
  var settingsSmartQuotes = document.getElementById("settingsSmartQuotes");
  var settingsQuoteSingle = document.getElementById("settingsQuoteSingle");
  var settingsQuoteDouble = document.getElementById("settingsQuoteDouble");
  var settingsSmartDashes = document.getElementById("settingsSmartDashes");
  var settingsUnicodePunct = document.getElementById("settingsUnicodePunct");
  var settingsCodeWrap = document.getElementById("settingsCodeWrap");
  var settingsCodeShiftIndent = document.getElementById("settingsCodeShiftIndent");
  var settingsCodeIndent = document.getElementById("settingsCodeIndent");
  var settingsDefaultCodeLang = document.getElementById("settingsDefaultCodeLang");
  var settingsAutoLangWhen = document.getElementById("settingsAutoLangWhen");
  var settingsMathInline = document.getElementById("settingsMathInline");
  var settingsLatexDelims = document.getElementById("settingsLatexDelims");
  var settingsCodeBlockMath = document.getElementById("settingsCodeBlockMath");
  var settingsPhysicsPkg = document.getElementById("settingsPhysicsPkg");
  var settingsMathNumbering = document.getElementById("settingsMathNumbering");
  var enableMathBtn = document.getElementById("enableMathBtn");
  var settingsSpaces = document.getElementById("settingsSpaces");
  var settingsShowBr = document.getElementById("settingsShowBr");
  var settingsBreakExport = document.getElementById("settingsBreakExport");
  var settingsExportDirMode = document.getElementById("settingsExportDirMode");
  var settingsExportReveal = document.getElementById("settingsExportReveal");
  var settingsFontAuto = document.getElementById("settingsFontAuto");
  var settingsFontCustom = document.getElementById("settingsFontCustom");
  var settingsZoom = document.getElementById("settingsZoom");
  var zoomResetBtn = document.getElementById("zoomResetBtn");
  var settingsCtrlWheelZoom = document.getElementById("settingsCtrlWheelZoom");
  var settingsReadingWpm = document.getElementById("settingsReadingWpm");
  var wpmResetBtn = document.getElementById("wpmResetBtn");
  var settingsShowToolbar = document.getElementById("settingsShowToolbar");
  var settingsDarkThemeToggle = document.getElementById("settingsDarkThemeToggle");
  var settingsDarkTheme = document.getElementById("settingsDarkTheme");
  var settingsAccentMode = document.getElementById("settingsAccentMode");
  var customShortcutsBtn = document.getElementById("customShortcutsBtn");
  var prefsSearch = document.getElementById("prefsSearch");
  var settingsDebug = document.getElementById("settingsDebug");
  var settingsShowBlockSource = document.getElementById("settingsShowBlockSource");
  var editorToolbar = document.getElementById("editorToolbar");
  var settingsFirstLineIndent = document.getElementById("settingsFirstLineIndent");
  var settingsImageRefs = document.getElementById("settingsImageRefs");
  var settingsAlwaysWordCount = document.getElementById("settingsAlwaysWordCount");
  var settingsHighlight = document.getElementById("settingsHighlight");
  var settingsInlineMath = document.getElementById("settingsInlineMath");
  var settingsOrderedMarker = document.getElementById("settingsOrderedMarker");
  var settingsCrlf = document.getElementById("settingsCrlf");
  var settingsThemeLight = document.getElementById("settingsThemeLight");
  var settingsThemeDark = document.getElementById("settingsThemeDark");
  var settingsThemeNewsprint = document.getElementById("settingsThemeNewsprint");
  var settingsThemePixyll = document.getElementById("settingsThemePixyll");
  var settingsUiTypora = document.getElementById("settingsUiTypora");
  var settingsUiObsidian = document.getElementById("settingsUiObsidian");
  var settingsUiLang = document.getElementById("settingsUiLang");
  var prefsSearchEmpty = document.getElementById("prefsSearchEmpty");
  var settingsAutosave = document.getElementById("settingsAutosave");
  var lineGutter = document.getElementById("lineGutter");
  var lineGutterCount = 0;
  var aboutModal = document.getElementById("aboutModal");
  var shortcutsModal = document.getElementById("shortcutsModal");
  var shortcutsList = document.getElementById("shortcutsList");
  var shortcutsResetBtn = document.getElementById("shortcutsResetBtn");
  var focusBtn = document.getElementById("focusBtn");
  var themeBtn = document.getElementById("themeBtn");
  var aboutVersion = document.getElementById("aboutVersion");
  var aboutBuild = document.getElementById("aboutBuild");
  var aboutRuntime = document.getElementById("aboutRuntime");
  var aboutPackage = document.getElementById("aboutPackage");
  var aboutFile = document.getElementById("aboutFile");
  var aboutStorage = document.getElementById("aboutStorage");
  var aboutRecovery = document.getElementById("aboutRecovery");
  var aboutBridge = document.getElementById("aboutBridge");
  var fileInput = document.getElementById("fileInput");
  var imageInput = document.getElementById("imageInput");
  var backupInput = document.getElementById("backupInput");

  var state = {
    saveStatus: { key: "ready" },
    theme: "github",
    osDark: false,
    uiStyle: "typora",
    mode: "split",
    focus: false,
    settings: null,
    slashIndex: 0,
    commandIndex: 0,
    activeSidePanel: "outline",
    singleSidePanel: false,
    sidePanelDrawer: null,
    matches: [],
    matchIndex: -1,
    activeSourceLine: 0,
    lastParse: null,
    saveTimer: null,
    visualTimer: null,
    typewriterTimer: null,
    visualSelectionRange: null,
    visualSlashIndex: 0,
    visualSlashBlock: null,
    visualSlashQuery: "",
    visualBlock: null,
    visualTable: null,
    visualTableCell: null,
    visualLink: null,
    visualWikiLink: null,
    visualKbd: null,
    visualReferenceLink: null,
    referenceEdits: {},
    visualFrontmatter: null,
    visualFootnoteRef: null,
    visualCallout: null,
    visualImage: null,
    visualCodeBlock: null,
    visualCodeSelection: null,
    visualMathBlock: null,
    visualInlineMath: null,
    visualDiagram: null,
    history: [],
    historyIndex: -1,
    historyTimer: null,
    historyPending: false,
    currentFileName: "",
    nativeFileBound: false,
    nativeFileToken: "",
    reloadFileToken: "",
    documentEpoch: 0,
    saveQueue: Promise.resolve(),
    lastPersistedSignature: "",
    requiresFileSave: false,
    lastBrowserWindowTitle: "",
    lastNativeWindowTitle: "",
    lastNativeTitleBarTheme: "",
    dirty: false,
    storageDiagnostic: null,
    recentDocuments: [],
    skipNextImportConfirm: false,
    skipNextBackupConfirm: false,
    restoringHistory: false,
    syncLock: false,
    rendering: false,
  };

  var nativeBridge = {
    nextId: 1,
    pending: {},
    debugFileSelfTest: false,
  };
  var nativeShell = {
    enabled: false,
    preferencesEnabled: false,
    contextMenusEnabled: false,
    shortcutsEnabled: false,
    inspectorSummaryEnabled: false,
    productInfoEnabled: false,
    timer: null,
    lastState: "",
    selection: null,
    menuSelection: null,
    inlineSelection: null,
    inlineToolbarVisible: false,
    inlineToolbarKey: "",
    dialogDepth: 0,
    contextMenu: null,
    nextContextMenuId: 1,
  };
  var nativePreferences = null;
  var nativeShortcuts = null;
  var nativeProductInfo = null;
  var nativeProductInfoSequence = 0;
  var nativeInspectorView = "summary";
  var outlineTab = "outline";
  var hostWindowWidth = 0;

  var blockCommands = [
    { id: "paragraph", key: "P", label: "Paragraph", run: function () { replaceCurrentLine(""); } },
    { id: "h1", key: "H1", label: "Heading 1", run: function () { applyHeading(1); } },
    { id: "h2", key: "H2", label: "Heading 2", run: function () { applyHeading(2); } },
    { id: "h3", key: "H3", label: "Heading 3", run: function () { applyHeading(3); } },
    { id: "quote", key: "Q", label: "Quote", run: toggleQuote },
    { id: "bullet", key: "UL", label: "Bullet list", run: function () { toggleLinePrefix(((state.settings && state.settings.unorderedMarker) || "-") + " "); } },
    { id: "ordered", key: "OL", label: "Ordered list", run: function () { toggleLinePrefix("1" + ((state.settings && state.settings.orderedMarker) || ".") + " "); } },
    { id: "task", key: "TD", label: "Task list", run: function () { toggleLinePrefix("- [ ] "); } },
    { id: "table", key: "TB", label: "Table", run: function () { insertTable(3, 3); } },
    { id: "codeblock", key: "</>", label: "Code block", run: insertCodeBlock },
    { id: "callout", key: "!", label: "Callout", run: function () { insertCallout("NOTE"); } },
    { id: "math", key: "$$", label: "Math block", run: insertMathBlock },
    { id: "footnote", key: "FN", label: "Footnote", run: insertFootnote },
    { id: "frontmatter", key: "FM", label: "Frontmatter", run: insertFrontmatter },
    { id: "hr", key: "HR", label: "Horizontal rule", run: function () { insertBlock("\n---\n"); } },
  ];

  var commands = [
    { id: "newDocument", group: "File", label: "New", shortcut: "Ctrl+N", run: createNewDocument },
    { id: "openDocument", group: "File", label: "Open…", shortcut: "Ctrl+O", run: handleImportClick },
    { id: "reloadFromDisk", group: "File", label: "Reload from disk", shortcut: "", run: reloadFromDisk },
    { id: "saveDocument", group: "File", label: "Save", shortcut: "Ctrl+S", run: handleSaveClick },
    { id: "saveDocumentAs", group: "File", label: "Save As…", shortcut: "Ctrl+Shift+S", run: exportMarkdown },
    { id: "revealCurrentFile", group: "File", label: "Open file location", shortcut: "", run: revealCurrentFileLocation },
    { id: "copyCurrentFilePath", group: "File", label: "Copy file path", shortcut: "", run: copyCurrentFilePath },
    { id: "exportHtml", group: "File", label: "Export HTML", shortcut: "", run: exportHtml },
    { id: "exportHtmlBare", group: "File", label: "Export HTML (without styles)", shortcut: "", run: exportHtmlBare },
    { id: "exportWord", group: "File", label: "Word-compatible HTML (.doc)", shortcut: "", run: exportWord },
    { id: "exportPlainText", group: "File", label: "Export plain text", shortcut: "", run: exportPlainText },
    { id: "copyMarkdown", group: "File", label: "Copy as Markdown", shortcut: "", run: copyMarkdown },
    { id: "copyHtml", group: "File", label: "Copy as HTML", shortcut: "", run: copyHtml },
    { id: "copyPlainText", group: "File", label: "Copy as plain text", shortcut: "", run: copyPlainText },
    { id: "shareDocument", group: "File", label: "Share document", shortcut: "", run: shareDocument },
    { id: "exportWorkspaceBackup", group: "File", label: "Export document backup…", shortcut: "", run: exportWorkspaceBackup },
    { id: "importWorkspaceBackup", group: "File", label: "Import document backup…", shortcut: "", run: importWorkspaceBackup },
    { id: "printDocument", group: "File", label: "Print", shortcut: "Ctrl+P", run: printDocument },
    { id: "clearRecentFiles", group: "File", label: "Clear recent files", shortcut: "", run: clearRecentDocuments },
    { id: "resetWorkspace", group: "File", label: "Reset local workspace", shortcut: "", run: resetWorkspace },
    { id: "insertToc", group: "Paragraph", label: "Insert table of contents", shortcut: "", run: insertMarkdownToc },
    { id: "copyToc", group: "Paragraph", label: "Copy table of contents", shortcut: "", run: copyMarkdownToc },
    { id: "refreshMath", group: "Paragraph", label: "Refresh all math", shortcut: "", run: refreshAllMath },
    { id: "mathblock", group: "Paragraph", label: "Math block", shortcut: "", run: function () { insertBlock("\n$$\n\\Lambda\n$$\n"); } },
    { id: "recentFiles", group: "File", label: "Recent files", shortcut: "", run: openRecentPanel },
    { id: "inlineMath", group: "Format", label: "Inline math", shortcut: "", run: function () { wrapSelection("$", "$", "LaTeX"); } },
    { id: "undo", group: "Edit", label: "Undo", shortcut: "Ctrl+Z", run: undoHistory },
    { id: "redo", group: "Edit", label: "Redo", shortcut: "Ctrl+Y", run: redoHistory },
    { id: "bold", group: "Format", label: "Bold", shortcut: "Ctrl+B", run: function () { wrapSelection("**", "**", "text"); } },
    { id: "italic", group: "Format", label: "Italic", shortcut: "Ctrl+I", run: function () { wrapSelection("_", "_", "text"); } },
    { id: "strike", group: "Format", label: "Strikethrough", shortcut: "Ctrl+Shift+X", run: function () { wrapSelection("~~", "~~", "text"); } },
    { id: "code", group: "Format", label: "Inline code", shortcut: "Ctrl+E", run: function () { wrapSelection("`", "`", "code"); } },
    { id: "mark", group: "Format", label: "Highlight", shortcut: "Ctrl+Shift+H", run: function () { wrapSelection("==", "==", "text"); } },
    { id: "underline", group: "Format", label: "Underline", shortcut: "Ctrl+U", run: function () { wrapSelection("<u>", "</u>", "text"); } },
    { id: "superscript", group: "Format", label: "Superscript", shortcut: "", run: function () { wrapSelection("^", "^", "2"); } },
    { id: "subscript", group: "Format", label: "Subscript", shortcut: "", run: function () { wrapSelection("~", "~", "2"); } },
    { id: "clearFormat", group: "Format", label: "Clear formatting", shortcut: "", run: stripInlineMarkdownFromSelection },
    { id: "pastePlainText", group: "Edit", label: "Paste as plain text", shortcut: "Ctrl+Shift+V", run: pasteAsPlainText },
    { id: "comment", group: "Format", label: "Comment", shortcut: "Ctrl+/", run: toggleComment },
    { id: "link", group: "Paragraph", label: "Link", shortcut: "Ctrl+L", run: insertLink },
    { id: "image", group: "Paragraph", label: "Image", shortcut: "", run: insertImage },
    { id: "paragraph", group: "Paragraph", label: "Paragraph", shortcut: "Ctrl+0", run: applyParagraph },
    { id: "h1", group: "Paragraph", label: "Heading 1", shortcut: "Ctrl+1", run: function () { applyHeading(1); } },
    { id: "h2", group: "Paragraph", label: "Heading 2", shortcut: "Ctrl+2", run: function () { applyHeading(2); } },
    { id: "h3", group: "Paragraph", label: "Heading 3", shortcut: "Ctrl+3", run: function () { applyHeading(3); } },
    { id: "h4", group: "Paragraph", label: "Heading 4", shortcut: "Ctrl+4", run: function () { applyHeading(4); } },
    { id: "h5", group: "Paragraph", label: "Heading 5", shortcut: "Ctrl+5", run: function () { applyHeading(5); } },
    { id: "h6", group: "Paragraph", label: "Heading 6", shortcut: "Ctrl+6", run: function () { applyHeading(6); } },
    { id: "headingLevelUp", group: "Paragraph", label: "Increase heading level", shortcut: "", run: function () { changeHeadingLevel(-1); } },
    { id: "headingLevelDown", group: "Paragraph", label: "Decrease heading level", shortcut: "", run: function () { changeHeadingLevel(1); } },
    { id: "quote", group: "Paragraph", label: "Quote", shortcut: "Ctrl+Shift+Q", run: toggleQuote },
    { id: "bullet", group: "Paragraph", label: "Bullet list", shortcut: "Ctrl+Shift+8", run: function () { toggleLinePrefix(((state.settings && state.settings.unorderedMarker) || "-") + " "); } },
    { id: "ordered", group: "Paragraph", label: "Ordered list", shortcut: "Ctrl+Shift+7", run: function () { toggleLinePrefix("1" + ((state.settings && state.settings.orderedMarker) || ".") + " "); } },
    { id: "task", group: "Paragraph", label: "Task list", shortcut: "Ctrl+Shift+9", run: function () { toggleLinePrefix("- [ ] "); } },
    { id: "toggleTaskStatus", group: "Paragraph", label: "Toggle task status", shortcut: "", run: toggleTaskStatusInSelection },
    { id: "indentLines", group: "Paragraph", label: "Increase indent", shortcut: "", run: function () { indentSourceLines(false); } },
    { id: "outdentLines", group: "Paragraph", label: "Decrease indent", shortcut: "", run: function () { indentSourceLines(true); } },
    { id: "table", group: "Paragraph", label: "Table", shortcut: "", run: function () { openTablePicker(); } },
    { id: "codeblock", group: "Paragraph", label: "Code block", shortcut: "", run: insertCodeBlock },
    { id: "callout", group: "Paragraph", label: "Callout", shortcut: "", run: function () { insertCallout("NOTE"); } },
    { id: "footnote", group: "Paragraph", label: "Footnote", shortcut: "", run: insertFootnote },
    { id: "frontmatter", group: "Paragraph", label: "YAML Front Matter", shortcut: "", run: insertFrontmatter },
    { id: "hr", group: "Paragraph", label: "Horizontal rule", shortcut: "", run: function () { insertBlock("\n---\n"); } },
    { id: "moveUp", group: "Paragraph", label: "Move block up", shortcut: "Alt+Up", run: function () { moveBlock(-1); } },
    { id: "moveDown", group: "Paragraph", label: "Move block down", shortcut: "Alt+Down", run: function () { moveBlock(1); } },
    { id: "duplicate", group: "Paragraph", label: "Duplicate block", shortcut: "Ctrl+Shift+D", run: duplicateBlock },
    { id: "deleteBlock", group: "Paragraph", label: "Delete block", shortcut: "Ctrl+Shift+Backspace", run: deleteBlock },
    { id: "find", group: "Edit", label: "Find", shortcut: "Ctrl+F", run: focusSearch },
    { id: "replace", group: "Edit", label: "Replace", shortcut: "Ctrl+H", run: focusReplace },
    { id: "findNext", group: "Edit", label: "Find next", shortcut: "F3", run: function () { jumpMatch(1); } },
    { id: "findPrevious", group: "Edit", label: "Find previous", shortcut: "Shift+F3", run: function () { jumpMatch(-1); } },
    { id: "goToLine", group: "Edit", label: "Go to line", shortcut: "Ctrl+G", run: promptGoToLine },
    { id: "palette", group: "View", label: "Command palette", shortcut: "Ctrl+K", run: openCommandPalette },
    { id: "toggleTheme", group: "Themes", label: "Toggle light/dark theme", shortcut: "Ctrl+Shift+T", run: toggleTheme },
    { id: "toggleUiStyle", group: "View", label: "Switch UI style (Typora / Obsidian)", shortcut: "", run: toggleUiStyle },
    { id: "typewriter", group: "View", label: "Typewriter mode", shortcut: "Ctrl+Alt+T", run: toggleTypewriter },
    { id: "fontLarger", group: "View", label: "Zoom in text", shortcut: "Ctrl+=", run: function () { changeFontSize(1); } },
    { id: "fontSmaller", group: "View", label: "Zoom out text", shortcut: "Ctrl+-", run: function () { changeFontSize(-1); } },
    { id: "fontReset", group: "View", label: "Actual text size", shortcut: "", run: resetFontSize },
    { id: "fullScreen", group: "View", label: "Full screen", shortcut: "F11", run: toggleFullScreen },
    { id: "shortcuts", group: "Help", label: "Keyboard shortcuts", shortcut: "Ctrl+Shift+/", run: openShortcuts },
    { id: "focus", group: "View", label: "Focus mode", shortcut: "Ctrl+Shift+F", run: toggleFocus },
    { id: "settings", group: "File", label: "Preferences", shortcut: "Ctrl+,", run: openSettings },
    { id: "userGuide", group: "Help", label: "User guide", shortcut: "F1", run: openUserGuide },
    { id: "licenses", group: "Help", label: "Open-source licenses", shortcut: "", run: openLicenses },
    { id: "authorizeDocumentImages", group: "Help", label: "Allow document image folder…", shortcut: "", run: authorizeDocumentImages },
    { id: "supportReport", group: "Help", label: "Save support report…", shortcut: "", run: exportSupportReport },
    { id: "about", group: "Help", label: "About", shortcut: "", run: openAbout },
  ];

  window.MarkdownStudioUwp = {
    receive: receiveNativeBridgeMessage,
    openFromNative: function (fileName, markdown, token, requestId) {
      return applyImportedMarkdown(markdown || "", fileName || "", { token: token || "", requestId: requestId || "" }).catch(function (error) {
        setSaveStatus("importFailed", error.message);
        if (!requestId) return false;
        return callNativeBridge("completeDocumentOpen", { requestId: requestId, accepted: false }).then(function () { return false; }, function () { return false; });
      });
    },
    bridgeReadyCheck: bridgeReadyCheck,
    saveForSuspension: saveForSuspension,
    getShellState: function () { return JSON.stringify(buildNativeShellState()); },
    setShellEnabled: function (enabled, preferencesEnabled, contextMenusEnabled, shortcutsEnabled, inspectorSummaryEnabled, productInfoEnabled, nativeWorkspaceEnabled) {
      nativeShell.enabled = enabled === "true" && hasNativeBridge();
      nativeShell.preferencesEnabled = nativeShell.enabled && preferencesEnabled === "true";
      nativeShell.contextMenusEnabled = nativeShell.enabled && contextMenusEnabled === "true";
      nativeShell.shortcutsEnabled = nativeShell.enabled && shortcutsEnabled === "true";
      nativeShell.inspectorSummaryEnabled = nativeShell.enabled && inspectorSummaryEnabled === "true";
      nativeShell.productInfoEnabled = nativeShell.enabled && productInfoEnabled === "true";
      var previousWorkspace = nativeShell.workspaceEnabled;
      nativeShell.workspaceEnabled = nativeShell.enabled && nativeWorkspaceEnabled === "true";
      if (nativeShell.workspaceEnabled) {
        outlinePanel.textContent = blocksPanel.textContent = "";
      } else if (previousWorkspace && state.lastParse) {
        hostWindowWidth = 0;
        renderDocumentPanels(state.lastParse);
      }
      app.setAttribute("data-native-workspace", String(nativeShell.workspaceEnabled));
      if (!nativeShell.contextMenusEnabled) nativeShell.contextMenu = null;
      app.setAttribute("data-native-shell", String(nativeShell.enabled));
      nativeShell.lastState = "";
      closeMenuBarMenus();
      applySidePanelVisibility();
      return String(nativeShell.enabled);
    },
    prepareMenu: function () {
      flushEditorInput();
      captureNativeShellSelection();
      nativeShell.menuSelection = nativeShell.selection;
      return JSON.stringify(buildNativeShellState());
    },
    executeMenuItem: executeNativeMenuItem,
    executeContextMenuItem: executeNativeContextMenuItem,
    clearContextMenu: clearNativeContextMenu,
    executeInlineToolbarAction: executeNativeInlineToolbarAction,
    getPreferencesState: function () { return nativePreferences ? JSON.stringify(buildNativePreferences()) : "false"; },
    changePreference: changeNativePreference,
    closePreferences: closeNativePreferences,
    getShortcutsState: function () { return nativeShortcuts ? JSON.stringify(buildNativeShortcuts()) : "false"; },
    changeShortcut: changeNativeShortcut,
    resetShortcuts: resetNativeShortcuts,
    closeShortcuts: closeNativeShortcuts,
    selectNativeOutlineTab: function (tab) {
      if (nativeEditorBlocked() || !sidePanelVisible("outline") || !/^(outline|blocks)$/.test(tab)) return "false";
      if (tab === outlineTab && state.settings.outlineCollapse !== false) setSidePanelOpen("outline", false);
      else setPanel(tab);
      return "true";
    },
    navigateNativeOutline: function (line, restoreFocus) {
      if (nativeEditorBlocked() || !sidePanelVisible("outline") || !/^\d+$/.test(line)) return "false";
      focusLine(Number(line), { skipFocus: restoreFocus === "false" });
      return "true";
    },
    closeNativeOutline: function () {
      if (nativeEditorBlocked() || !sidePanelVisible("outline")) return "false";
      setSidePanelOpen("outline", false);
      return "true";
    },
    setHostInteractionMode: setHostInteractionMode,
    executeNativeInspectorDetail: executeNativeInspectorDetail,
    executeInspectorSummaryAction: executeInspectorSummaryAction,
    invokeProductInfoAction: invokeProductInfoAction,
    closeProductInfo: closeNativeProductInfo,
    dismissWebModal: dismissWebModal,
    focusPreferencesCompanion: function () {
      if (!nativePreferences || !modalFrames.length) return "false";
      var modal = modalFrames[modalFrames.length - 1].modal;
      if (!modal.contains(document.activeElement)) (modalFocusables(modal)[0] || modal).focus();
      return "true";
    },
    renameDocument: function (title) {
      if (!nativeShell.enabled || nativeEditorBlocked()) return "false";
      docTitle.value = title;
      scheduleSave();
      queueHistory("title");
      return "true";
    },
  };

  window.__MarkdownStudioTest = {
    syncPreview: function (options) {
      syncAndRefreshPreview({ forceSerialize: Boolean(options && options.serialize) });
    },
    isDirty: function () {
      updateDirtyState();
      return state.dirty;
    },
    getWindowTitle: function () {
      return formatWindowTitle();
    },
    syncNativeTitleBarTheme: syncNativeTitleBarTheme,
    getSettings: function () {
      return {
        fontSize: state.settings.fontSize,
        lineWidth: state.settings.lineWidth,
        spellcheck: state.settings.spellcheck,
        showOutline: state.settings.showOutline,
        showInspector: state.settings.showInspector,
        showStatus: state.settings.showStatus,
        uiStyle: state.uiStyle,
        typewriter: state.settings.typewriter,
      };
    },
    getAboutInfo: getAboutInfo,
    countDocumentStats: countDocumentStats,
    focusSearch: focusSearch,
    promptGoToLine: promptGoToLine,
    buildHtmlExport: buildStandaloneHtmlExport,
    preparePortableHtmlExport: preparePortableHtmlExport,
    preparePortableMarkdown: preparePortableMarkdown,
    insertImageFile: insertImageFile,
    authorizeDocumentImages: authorizeDocumentImages,
    buildPlainTextExport: buildPlainTextExport,
    exportPlainText: exportPlainText,
    copyMarkdown: copyMarkdown,
    copyHtml: copyHtml,
    copyPlainText: copyPlainText,
    shareDocument: shareDocument,
    openExternalLink: openExternalLink,
    buildMarkdownToc: buildMarkdownToc,
    insertMarkdownToc: insertMarkdownToc,
    copyMarkdownToc: copyMarkdownToc,
    inspectAutosave: inspectAutosave,
    buildWorkspaceBackup: buildWorkspaceBackup,
    applyWorkspaceBackup: applyWorkspaceBackup,
    exportWorkspaceBackup: exportWorkspaceBackup,
    importWorkspaceBackup: importWorkspaceBackup,
    revealCurrentFileLocation: revealCurrentFileLocation,
    copyCurrentFilePath: copyCurrentFilePath,
    printDocument: printDocument,
    clearRecentDocuments: clearRecentDocuments,
    resetWorkspace: resetWorkspace,
    newDocument: createNewDocument,
    editorSnapshot: function () { return visualEditorCore ? visualEditorCore.snapshot() : null; },
    visualListEnter: handleVisualListEnter,
    visualListIndent: handleVisualListIndent,
    getMode: function () { return state.mode; },
    flushInput: flushEditorInput,
    visualQuoteEnter: handleVisualQuoteEnter,
    visualTableTab: handleVisualTableTab,
    openShortcuts: openShortcuts,
    applyTypewriterScroll: applyTypewriterScroll,
    visualInlineAutoConvert: runVisualInlineAutoConvert,
    applyDroppedFileParts: applyCombinedDroppedFileParts,
    buildDroppedFilesMarkdown: createCombinedDroppedFilesMarkdown,
    formatMarkdownLink: createMarkdownLink,
    formatMarkdownImage: createMarkdownImage,
    pasteClipboard: applyClipboardPaste,
    debugRunFileSelfTest: debugRunFileSelfTest,
    debugRunImageSelfTest: function () { return callNativeBridge("debugRunImageSelfTest", {}); },
    saveForSuspension: saveForSuspension,
  };

  var MENUBAR_DEFINITIONS = [
    { name: "file", label: "File", entries: [
      { command: "newDocument", domId: "newBtn" }, { command: "openDocument", domId: "importBtn" }, { command: "reloadFromDisk" }, { command: "saveDocument", domId: "saveBtn" }, { command: "saveDocumentAs", domId: "exportMdBtn" }, null,
      { command: "exportHtml", domId: "exportHtmlBtn" }, { command: "exportHtmlBare" }, { command: "exportWord" }, { command: "exportPlainText" }, { command: "shareDocument" }, { command: "printDocument", domId: "printBtn" }, null,
      { command: "copyCurrentFilePath" }, { command: "revealCurrentFile" }, { command: "recentFiles" }, null,
      { command: "exportWorkspaceBackup" }, { command: "importWorkspaceBackup" }, null,
      { command: "settings", domId: "settingsBtn" }, null,
      { command: "resetWorkspace" } ] },
    { name: "edit", label: "Edit", entries: [
      { command: "undo", domId: "undoBtn" }, { command: "redo", domId: "redoBtn" }, null,
      { command: "find" }, { command: "replace" }, { command: "goToLine" }, null,
      { command: "copyMarkdown" }, { command: "copyHtml" }, { command: "copyPlainText" }, null,
      { command: "pastePlainText" } ] },
    { name: "paragraph", label: "Paragraph", entries: [
      { command: "paragraph" }, { command: "h1" }, { command: "h2" }, { command: "h3" }, { command: "h4" }, { command: "h5" }, { command: "h6" }, null,
      { command: "headingLevelUp" }, { command: "headingLevelDown" }, null,
      { command: "task" }, { command: "toggleTaskStatus" }, { command: "indentLines" }, { command: "outdentLines" }, null,
      { command: "table" }, { command: "codeblock" }, { command: "callout" }, { command: "footnote" }, { command: "frontmatter" }, { command: "hr" } ] },
    { name: "format", label: "Format", entries: [
      { command: "bold" }, { command: "italic" }, { command: "strike" }, { command: "underline" }, { command: "mark" }, { command: "code" }, null,
      { command: "superscript" }, { command: "subscript" }, { command: "inlineMath" }, { command: "comment" }, { command: "clearFormat" }, null,
      { command: "link" }, { command: "image" }, { command: "insertToc" }, { command: "copyToc" }, { command: "refreshMath" } ] },
    { name: "view", label: "View", entries: [
      { mode: "write" }, { mode: "source" }, { mode: "read" }, null,
      { command: "focus" }, { command: "typewriter" }, { command: "fullScreen" }, null,
      { command: "fontLarger" }, { command: "fontSmaller" }, { command: "fontReset" }, null,
      { panel: "outline", label: "Outline sidebar" }, { panel: "inspector", label: "Inspector sidebar" },
      { command: "toggleUiStyle" }, { command: "palette" } ] },
    { name: "themes", label: "Themes", entries: [
      { theme: "github", label: "GitHub (Light)" }, { theme: "night", label: "Night (Dark)" }, { theme: "newsprint", label: "Newsprint (Paper)" }, { theme: "pixyll", label: "Pixyll (Editorial)" }, null,
      { uiStyle: "typora", label: "Typora style" }, { uiStyle: "obsidian", label: "Obsidian style" }, null,
      { command: "toggleTheme" } ] },
    { name: "help", label: "Help", entries: [
      { command: "userGuide" }, { command: "authorizeDocumentImages" }, { command: "supportReport" },
      { command: "shortcuts" }, { command: "licenses" }, { command: "about", domId: "aboutBtn" } ] },
  ];
  var openMenuName = null;
  var menubarRoot = null;
  var contextMenuEl = null;

  var SAVE_STATUS_I18N = {
    autosaveRecovered: { en: "Recovered autosave", "zh-CN": "已恢复自动保存的草稿" },
    backupExportFailed: { en: "Backup export failed", "zh-CN": "备份导出失败" },
    backupExported: { en: "Exported backup", "zh-CN": "已导出备份" },
    backupImportFailed: { en: "Backup import failed", "zh-CN": "备份导入失败" },
    backupImported: { en: "Imported backup", "zh-CN": "已导入备份" },
    backupIncomplete: { en: "Backup incomplete", "zh-CN": "备份未完成" },
    clipboardUnavailable: { en: "Clipboard unavailable", "zh-CN": "剪贴板不可用" },
    copied: { en: "Copied", "zh-CN": "已复制" },
    downloadFailed: { en: "Download failed", "zh-CN": "下载失败" },
    downloadStarted: { en: "Download started", "zh-CN": "已开始下载" },
    draftCurrent: { en: "Local draft up to date", "zh-CN": "本地草稿已是最新版本" },
    draftSaved: { en: "Draft stored locally; file not saved", "zh-CN": "草稿已保存在本地，文件尚未保存" },
    droppedFilesMerged: { en: "Merged dropped files", "zh-CN": "已合并拖入的文件" },
    edited: { en: "Edited", "zh-CN": "已编辑" },
    exportFailed: { en: "Export failed", "zh-CN": "导出失败" },
    exportIncomplete: { en: "Export incomplete", "zh-CN": "导出未完成" },
    exported: { en: "Exported", "zh-CN": "已导出" },
    fileBindingClearFailed: { en: "Native file binding could not be cleared", "zh-CN": "无法解除文件关联" },
    fileLocationOpened: { en: "Opened file location", "zh-CN": "已打开文件位置" },
    fileLocationRequiresUwp: { en: "File location requires UWP", "zh-CN": "打开文件位置需使用 UWP 应用" },
    fileLocationUnavailable: { en: "File location unavailable", "zh-CN": "无法访问文件位置" },
    filePathCopied: { en: "Copied file path", "zh-CN": "已复制文件路径" },
    filePathRequiresUwp: { en: "File path requires UWP", "zh-CN": "获取文件路径需使用 UWP 应用" },
    filePathUnavailable: { en: "File path unavailable", "zh-CN": "无法获取文件路径" },
    htmlCopied: { en: "Copied HTML", "zh-CN": "已复制 HTML" },
    htmlCopyFailed: { en: "HTML copy failed", "zh-CN": "复制 HTML 失败" },
    htmlExportFailed: { en: "HTML export failed", "zh-CN": "HTML 导出失败" },
    htmlExportIncomplete: { en: "HTML export incomplete", "zh-CN": "HTML 导出未完成" },
    htmlExported: { en: "Exported HTML", "zh-CN": "已导出 HTML" },
    imageEmbeddedWithoutFolder: { en: "Image embedded; document folder access was not granted", "zh-CN": "文档文件夹未获授权，已改为嵌入图片" },
    imageFolderAccessFailed: { en: "Image folder access failed", "zh-CN": "无法访问图片文件夹" },
    imageFolderAccessRequired: { en: "Allow document image folder access to load local images", "zh-CN": "请授权访问文档的图片文件夹，以加载本地图片" },
    imageInsertFailed: { en: "Image insertion failed", "zh-CN": "插入图片失败" },
    imageReadFailed: { en: "The image could not be read. No image was inserted.", "zh-CN": "无法读取图片" },
    importFailed: { en: "Import failed", "zh-CN": "导入失败" },
    invalidBackup: { en: "Invalid backup", "zh-CN": "备份文件无效" },
    invalidRegex: { en: "Invalid regex", "zh-CN": "正则表达式无效" },
    lastDocumentReopened: { en: "Reopened last document", "zh-CN": "已重新打开上次的文档" },
    linkOpened: { en: "Opened link", "zh-CN": "已打开链接" },
    linkUnavailable: { en: "Link unavailable", "zh-CN": "无法打开链接" },
    localImagesUnavailable: { en: "Local images unavailable", "zh-CN": "无法加载本地图片" },
    markdownCopied: { en: "Copied Markdown", "zh-CN": "已复制 Markdown" },
    noHeadings: { en: "No headings", "zh-CN": "文档没有标题" },
    noUnsaved: { en: "No unsaved file changes", "zh-CN": "文件没有未保存的修改" },
    openFileRequired: { en: "Save or open a file first", "zh-CN": "请先保存或打开文件" },
    printFailed: { en: "Print failed", "zh-CN": "打印失败" },
    printRequested: { en: "Print requested", "zh-CN": "已请求打印" },
    printUnavailable: { en: "Print unavailable", "zh-CN": "无法打印" },
    ready: { en: "Ready", "zh-CN": "就绪" },
    recentCleared: { en: "Cleared recent files", "zh-CN": "已清除最近文件记录" },
    recentOpenFailed: { en: "Recent file failed", "zh-CN": "无法打开最近文件" },
    recentRemoved: { en: "Removed recent", "zh-CN": "已移除最近文件记录" },
    recentRequiresUwp: { en: "Recent files require UWP", "zh-CN": "最近文件需在 UWP 应用中打开" },
    recentTokenRemoveFailed: { en: "Recent token could not be removed", "zh-CN": "无法移除最近文件的访问记录" },
    recentTokensClearFailed: { en: "Recent tokens could not be cleared", "zh-CN": "无法清除最近文件的访问记录" },
    reloadFailed: { en: "Reload failed", "zh-CN": "重新加载失败" },
    reloadNoFile: { en: "No file bound to reload", "zh-CN": "没有可以重新加载的关联文件" },
    reloadRequiresUwp: { en: "Reload requires UWP", "zh-CN": "重新加载文件需使用 UWP 应用" },
    saveBeforeImageFolderAccess: { en: "Save the document in the Windows app before allowing its image folder", "zh-CN": "请在 Windows 应用中保存文档，再授权访问图片文件夹" },
    saveFailed: { en: "Save failed", "zh-CN": "文件保存失败" },
    saveIncomplete: { en: "Save incomplete", "zh-CN": "文件保存未完成" },
    savedCopyWithLaterEdits: { en: "Portable copy saved; newer edits remain in the original document", "zh-CN": "已保存便携副本，原文档保留了之后的修改" },
    savedFile: { en: "Saved to file", "zh-CN": "已保存到文件" },
    savedPortableCopy: { en: "Portable copy saved; undo history starts in this copy", "zh-CN": "已保存便携副本，撤销历史将从此副本开始" },
    savedSnapshotWithLaterEdits: { en: "Saved snapshot; newer changes remain", "zh-CN": "已保存文档快照，还有后续修改" },
    selfTestFailed: { en: "UWP self-test failed", "zh-CN": "UWP 自检失败" },
    selfTestPassed: { en: "UWP self-test passed", "zh-CN": "UWP 自检通过" },
    shareCanceled: { en: "Share canceled", "zh-CN": "已取消分享" },
    shareFailed: { en: "Share failed", "zh-CN": "分享失败" },
    shareOpened: { en: "Share opened", "zh-CN": "已打开分享界面" },
    shareUnavailable: { en: "Share unavailable", "zh-CN": "无法分享" },
    shareUnavailableMarkdownCopied: { en: "Share unavailable; copied Markdown", "zh-CN": "无法分享，已复制 Markdown" },
    someLocalImagesUnavailable: { en: "Some local images are unavailable. Check their paths and document folder access.", "zh-CN": "部分本地图片无法加载。请检查图片路径和文档文件夹的访问权限。" },
    storageUnavailable: { en: "Storage unavailable", "zh-CN": "存储不可用" },
    syncing: { en: "Syncing", "zh-CN": "正在同步" },
    textCopied: { en: "Copied text", "zh-CN": "已复制文本" },
    textExportIncomplete: { en: "Text export incomplete", "zh-CN": "文本导出未完成" },
    textExported: { en: "Exported text", "zh-CN": "已导出文本" },
    tocCopied: { en: "Copied TOC", "zh-CN": "已复制目录" },
    tocInserted: { en: "Inserted TOC", "zh-CN": "已插入目录" },
    unsaved: { en: "Unsaved file changes", "zh-CN": "文件有未保存的修改" },
    wentToLine: { en: "Line {line}", "zh-CN": "第 {line} 行" },
    workspaceReset: { en: "Workspace reset", "zh-CN": "已重置工作区" },
  };

  var UI_I18N_EN = {};
  var UI_I18N_ZH = {
    "dialog.input": "输入内容",
    "dialog.label": "对话框",
    "editor.alignColumnCenter": "列居中对齐",
    "editor.alignColumnLeft": "列左对齐",
    "editor.alignColumnRight": "列右对齐",
    "editor.blockTools": "块操作工具",
    "editor.bold": "加粗",
    "editor.code": "代码",
    "editor.deleteBlock": "删除块",
    "editor.deleteColumn": "删除列",
    "editor.deleteRow": "删除行",
    "editor.duplicateBlock": "复制块",
    "editor.highlight": "高亮",
    "editor.inlineCode": "行内代码",
    "editor.inlineTools": "行内选区工具",
    "editor.insertBlockBelow": "在下方插入块",
    "editor.insertColumnLeft": "在左侧插入列",
    "editor.insertColumnRight": "在右侧插入列",
    "editor.insertRowAbove": "在上方插入行",
    "editor.insertRowBelow": "在下方插入行",
    "editor.italic": "斜体",
    "editor.link": "链接",
    "editor.moveBlockDown": "下移块",
    "editor.moveBlockUp": "上移块",
    "editor.preview": "渲染预览",
    "editor.region": "Markdown 编辑器",
    "editor.selectionToolbar": "选区工具栏",
    "editor.source": "Markdown 源码",
    "editor.strike": "删除线",
    "editor.tablePicker": "表格尺寸选择",
    "editor.tableTools": "表格工具",
    "editor.toBullet": "转换为无序列表",
    "editor.toCallout": "转换为提示框",
    "editor.toCode": "转换为代码块",
    "editor.toHeading1": "转换为 1 级标题",
    "editor.toHeading2": "转换为 2 级标题",
    "editor.toHeading3": "转换为 3 级标题",
    "editor.toHeading4": "转换为 4 级标题",
    "editor.toHeading5": "转换为 5 级标题",
    "editor.toHeading6": "转换为 6 级标题",
    "editor.toParagraph": "转换为段落",
    "editor.toQuote": "转换为引用",
    "prefs.appearance.fontSizeModeAria": "字体大小模式",
    "prefs.appearance.readingSpeedAria": "阅读速度（词/分钟）",
    "search.options": "搜索选项",
    "shell.panelShortcuts": "侧栏快捷操作",
    "shell.quickActions": "快捷操作",
    "shell.viewMode": "视图模式",
    "menu.aria": "应用菜单",
    "title.aria": "文档标题",
    "quick.palette": "命令面板",
    "quick.paletteTitle": "命令面板 (Ctrl+K)",
    "quick.focus": "专注模式",
    "quick.focusTitle": "专注模式 (Ctrl+Shift+F)",
    "quick.theme": "切换主题",
    "quick.themeTitle": "切换深浅主题 (Ctrl+Shift+T)",
    "quick.outline": "切换左侧导航栏",
    "sidebar.outline": "左侧导航栏",
    "sidebar.inspector": "右侧检查栏",
    "quick.search": "查找",
    "quick.settings": "偏好设置",
    "toolbar.aria": "编辑器工具栏",
    "toolbar.h1": "一级标题 (Ctrl+1)",
    "toolbar.h1Aria": "一级标题",
    "toolbar.h2": "二级标题 (Ctrl+2)",
    "toolbar.h2Aria": "二级标题",
    "toolbar.h3": "三级标题 (Ctrl+3)",
    "toolbar.h3Aria": "三级标题",
    "toolbar.bold": "加粗 (Ctrl+B)",
    "toolbar.boldAria": "加粗",
    "toolbar.italic": "斜体 (Ctrl+I)",
    "toolbar.italicAria": "斜体",
    "toolbar.underline": "下划线 (Ctrl+U)",
    "toolbar.underlineAria": "下划线",
    "toolbar.strike": "删除线 (Ctrl+Shift+X)",
    "toolbar.strikeAria": "删除线",
    "toolbar.mark": "高亮 (Ctrl+Shift+H)",
    "toolbar.markAria": "高亮",
    "toolbar.superscript": "上标",
    "toolbar.superscriptAria": "上标",
    "toolbar.subscript": "下标",
    "toolbar.subscriptAria": "下标",
    "toolbar.code": "行内代码 (Ctrl+E)",
    "toolbar.codeAria": "行内代码",
    "toolbar.bullet": "无序列表 (Ctrl+Shift+8)",
    "toolbar.bulletAria": "无序列表",
    "toolbar.ordered": "有序列表 (Ctrl+Shift+7)",
    "toolbar.orderedAria": "有序列表",
    "toolbar.task": "任务列表 (Ctrl+Shift+9)",
    "toolbar.taskAria": "任务列表",
    "toolbar.quote": "引用 (Ctrl+Shift+Q)",
    "toolbar.quoteAria": "引用",
    "toolbar.link": "超链接 (Ctrl+L)",
    "toolbar.linkAria": "超链接",
    "toolbar.image": "图像",
    "toolbar.imageAria": "图像",
    "toolbar.table": "表格",
    "toolbar.tableAria": "表格",
    "toolbar.codeblock": "代码块",
    "toolbar.codeblockAria": "代码块",
    "toolbar.inlineMath": "内联公式",
    "toolbar.inlineMathAria": "内联公式",
    "toolbar.mathblock": "公式块",
    "toolbar.mathblockAria": "公式块",
    "toolbar.hr": "水平分割线",
    "toolbar.hrAria": "水平分割线",
    "toolbar.clearFormat": "清除样式",
    "toolbar.clearFormatAria": "清除样式",
    "panel.outline": "大纲",
    "panel.blocks": "块结构",
    "panel.search": "查找与替换",
    "panel.recent": "最近文件",
    "panel.clearRecent": "清除最近文件",
    "panel.metadata": "元数据",
    "panel.references": "引用与脚注",
    "search.find": "查找",
    "search.replace": "替换",
    "search.caseTitle": "区分大小写",
    "search.word": "全词",
    "search.wordTitle": "全词匹配",
    "search.regexTitle": "使用正则表达式",
    "search.prev": "上一个",
    "search.prevTitle": "上一个匹配",
    "search.next": "下一个",
    "search.nextTitle": "下一个匹配",
    "search.replaceBtn": "替换",
    "search.replaceBtnTitle": "替换当前匹配",
    "search.all": "全部",
    "search.allTitle": "替换全部匹配",
    "mode.write": "编辑",
    "mode.writeTitle": "编辑模式",
    "mode.source": "源代码",
    "mode.sourceTitle": "源代码模式",
    "mode.read": "只读",
    "mode.readTitle": "只读模式",
    "palette.aria": "命令面板",
    "palette.placeholder": "输入命令…",
    "palette.commands": "命令",
    "palette.empty": "没有匹配的命令",
    "palette.searchAria": "搜索命令",
    "common.close": "关闭",
    "common.reset": "重置",
    "prefs.title": "偏好设置",
    "prefs.searchPlaceholder": "查找设置…",
    "prefs.searchAria": "查找设置",
    "prefs.closeTitle": "关闭偏好设置",
    "prefs.searchEmpty": "没有匹配的设置项",
    "prefs.nav.file": "文件",
    "prefs.nav.editor": "编辑器",
    "prefs.nav.images": "图像",
    "prefs.nav.markdown": "Markdown",
    "prefs.nav.export": "导出",
    "prefs.nav.appearance": "外观",
    "prefs.nav.general": "通用",
    "prefs.nav.label": "设置类别",
    "prefs.common.spaces2": "2 空格",
    "prefs.common.spaces4": "4 空格",
    "prefs.common.spaces8": "8 空格",
    "prefs.file.startupSection": "启动选项",
    "prefs.file.startupOption": "启动时",
    "prefs.file.launchNew": "打开新文档",
    "prefs.file.launchReopen": "重新打开上次的文件",
    "prefs.file.outlineCollapse": "再次点击当前标签时折叠左侧导航栏",
    "prefs.file.defaultExt": "默认文件扩展名",
    "prefs.file.extTxt": "纯文本 (.txt)",
    "prefs.file.saveRecoverySection": "保存与恢复",
    "prefs.file.autosave": "自动保存本地草稿",
    "prefs.file.autosaveSwitch": "切换文件时刷新本地草稿",
    "prefs.file.recordHistory": "记录最近打开的文件",
    "prefs.file.resetDraft": "重置本地草稿",
    "prefs.file.clearRecent": "清除最近文件记录",
    "prefs.file.dropSection": "拖入文件到窗口时",
    "prefs.file.dropMd": "当拖入 Markdown 文件时",
    "prefs.file.dropOther": "当拖入纯文本文件时",
    "prefs.file.dropOpen": "在编辑器中打开",
    "prefs.file.dropImport": "导入为未绑定草稿",
    "prefs.file.dropFolder": "当拖入文件夹时",
    "prefs.file.singleDocMode": "单文档编辑模式",
    "prefs.file.singleDocHint": "每次仅编辑一个文档。可通过“最近文件”返回其他文档；切换前请保存更改。",
    "prefs.editor.indentSection": "默认缩进（用于源代码列表续行与 Tab 缩进）",
    "prefs.editor.alignIndent": "按 Enter 自动续行列表和引用",
    "prefs.editor.indentSize": "默认缩进宽度",
    "prefs.editor.pairSection": "成对符号补全",
    "prefs.editor.autoPairBrackets": "自动匹配括号和引号",
    "prefs.editor.autoPairMarkdown": "自动匹配 Markdown 字符（$、*、_、~、`）",
    "prefs.editor.autocompleteSection": "自动补全",
    "prefs.editor.emoji": "开启 Emoji 自动补全（:smile: → 😄）",
    "prefs.editor.liveRenderSection": "即时渲染",
    "prefs.editor.showBlockSource": "显示当前行内语法或公式块的 Markdown 源码",
    "prefs.editor.copySection": "默认复制行为 (Ctrl+C)",
    "prefs.editor.copyMarkdown": "复制渲染文本时同时复制为 Markdown 源码",
    "prefs.editor.copyLine": "源代码模式下未选中文本时复制或剪切整行",
    "prefs.editor.lineEndSection": "默认换行符（用于保存的文件）",
    "prefs.editor.lineEnding": "默认换行符",
    "prefs.editor.spellSection": "拼写检查",
    "prefs.editor.spellcheck": "启用拼写检查",
    "prefs.editor.spellLang": "文档语言",
    "prefs.editor.langAuto": "跟随系统语言",
    "prefs.editor.langEn": "英语 (en)",
    "prefs.editor.langZhCn": "简体中文 (zh-CN)",
    "prefs.editor.langZhTw": "繁体中文 (zh-TW)",
    "prefs.editor.langJa": "日语 (ja)",
    "prefs.editor.langKo": "韩语 (ko)",
    "prefs.editor.langFr": "法语 (fr)",
    "prefs.editor.langDe": "德语 (de)",
    "prefs.editor.langEs": "西班牙语 (es)",
    "prefs.editor.typewriterSection": "打字机模式与行号",
    "prefs.editor.typewriter": "打字机模式（编辑时尽量保持光标居中）",
    "prefs.editor.sourceLineNumbers": "源代码模式显示行号",
    "prefs.editor.codeLineNumbers": "代码块显示行号",
    "prefs.images.insertSection": "插入图片时…",
    "prefs.images.imgLocal": "对本地图片应用 URL 格式化",
    "prefs.images.imgNetwork": "对网络图片应用 URL 格式化",
    "prefs.images.syntaxSection": "图片路径偏好",
    "prefs.images.imageRefs": "优先保存到同级 .assets 文件夹",
    "prefs.images.imgDotSlash": "为相对路径添加 ./ 前缀",
    "prefs.images.imgEscape": "自动转义图片 URL 中的空格和括号",
    "prefs.images.hint": "已保存的文档可将图片复制到同级 .assets 文件夹（Windows 可能会请求选择文档所在文件夹）。未保存文档与浏览器模式会内嵌图片数据。移动 .md 文件时请一并保留 .assets 文件夹。",
    "prefs.md.syntaxSection": "Markdown 语法偏好（用于菜单和快捷键命令）",
    "prefs.md.strict": "严格模式（避免引用与列表直接互相嵌套）",
    "prefs.md.headingStyle": "标题样式",
    "prefs.md.unorderedList": "无序列表符号",
    "prefs.md.orderedList": "有序列表符号",
    "prefs.md.extSection": "Markdown 扩展语法",
    "prefs.md.autolink": "自动识别链接（例：https://example.com）",
    "prefs.md.inlineMath": "内联公式（例：$\\LaTeX$）",
    "prefs.md.sub": "下标（例：H~2~O）",
    "prefs.md.sup": "上标（例：X^2^）",
    "prefs.md.highlight": "高亮（例：==key==）",
    "prefs.md.diagrams": "图表（Mermaid、流程图、时序图）",
    "prefs.md.gfmAlerts": "GitHub 风格提醒框（[!NOTE] 等）",
    "prefs.md.smartySection": "智能标点",
    "prefs.md.smartyMode": "转换时机",
    "prefs.md.smartyInput": "输入时转换",
    "prefs.md.smartyPaste": "输入与粘贴时转换",
    "prefs.md.smartyOff": "不转换",
    "prefs.md.smartQuotes": "智能引号",
    "prefs.md.quoteStyle": "引号样式",
    "prefs.md.singleQuoteAria": "单引号样式",
    "prefs.md.doubleQuoteAria": "双引号样式",
    "prefs.md.singleCurly": "'abc'（弯引号）",
    "prefs.md.singleStraight": "'abc'（直引号）",
    "prefs.md.doubleCurly": "\"abc\"（弯引号）",
    "prefs.md.doubleStraight": "\"abc\"（直引号）",
    "prefs.md.smartDashes": "智能破折号（-- → –，--- → —）",
    "prefs.md.unicodePunct": "渲染段落时转换排版标点",
    "prefs.md.codeSection": "代码块",
    "prefs.md.codeWrap": "代码块长行自动换行",
    "prefs.md.codeShiftIndent": "允许使用 Shift+Tab 减少代码行缩进",
    "prefs.md.codeIndent": "代码缩进宽度",
    "prefs.md.defaultCodeLang": "默认代码块语言",
    "prefs.md.defaultCodeLangPlaceholder": "（空）",
    "prefs.md.autoLangWhen": "自动填充默认语言",
    "prefs.md.autoLangCmd": "通过菜单或命令插入代码块时",
    "prefs.md.autoLangNever": "从不自动添加",
    "prefs.md.mathSection": "数学公式",
    "prefs.md.latexDelims": "支持 LaTeX 定界符 \\( \\) 与 \\[ \\]",
    "prefs.md.codeBlockMath": "支持 ```math 公式块",
    "prefs.md.physicsPkg": "启用 physics 常用物理宏（\\grad, \\div, \\curl, \\abs, \\norm, \\order）",
    "prefs.md.mathNumbering": "公式自动编号",
    "prefs.md.mathNumNone": "不启用自动编号",
    "prefs.md.mathNumDoc": "按文档顺序编号",
    "prefs.md.enableMathBtn": "一键启用内联公式和代码块公式",
    "prefs.md.whitespaceSection": "空格与换行",
    "prefs.md.spaces": "空格处理",
    "prefs.md.spacesPreserve": "保留连续空格",
    "prefs.md.spacesCollapse": "合并连续空格",
    "prefs.md.showBr": "将单个换行渲染为 <br/>",
    "prefs.md.firstLineIndent": "段落首行缩进 (2em)",
    "prefs.md.exportBreaksSection": "导出换行处理",
    "prefs.md.breakExport": "导出时的软换行",
    "prefs.md.breakPreserve": "保留软换行",
    "prefs.md.breakCollapse": "将软换行合并为空格",
    "prefs.export.formatsSection": "支持的导出格式（文件菜单）",
    "prefs.export.fmtPdf": "PDF（打印 / 另存为 PDF，Ctrl+P）",
    "prefs.export.fmtHtml": "HTML（带样式的独立网页）",
    "prefs.export.fmtHtmlBare": "HTML（无样式）",
    "prefs.export.locationSection": "导出位置",
    "prefs.export.startingFolder": "默认起始目录",
    "prefs.export.dirAuto": "在保存对话框中选择",
    "prefs.export.dirDocs": "从“文档”文件夹开始",
    "prefs.export.afterSection": "导出完成后",
    "prefs.export.reveal": "打开导出文件所在目录",
    "prefs.export.wordNote": "如需分享，推荐导出 HTML 或打印为 PDF。Word 兼容导出生成的是内嵌 HTML 的 .doc 文件，并非原生 .docx；发送前请在接收端 Word 中检查排版和公式。",
    "prefs.appearance.typographySection": "字体与排版",
    "prefs.appearance.fontSizeMode": "字体大小",
    "prefs.appearance.fontAuto": "自动（推荐）",
    "prefs.appearance.fontCustom": "自定义",
    "prefs.appearance.customFontSize": "自定义字号",
    "prefs.appearance.lineWidth": "编辑区宽度",
    "prefs.appearance.zoomSection": "缩放",
    "prefs.appearance.zoom": "缩放比例",
    "prefs.appearance.resetZoom": "重置缩放",
    "prefs.appearance.ctrlWheelZoom": "按住 Ctrl 滚动鼠标滚轮缩放",
    "prefs.appearance.statusSection": "状态栏",
    "prefs.appearance.showStatus": "显示状态栏",
    "prefs.appearance.showWordCount": "显示字符数与阅读时长",
    "prefs.appearance.readingSpeed": "阅读速度",
    "prefs.appearance.wpmUnit": "词/分钟",
    "prefs.appearance.toolbarSection": "工具栏",
    "prefs.appearance.showToolbar": "显示格式工具栏",
    "prefs.appearance.themeSection": "主题与界面风格",
    "prefs.appearance.theme": "主题",
    "prefs.appearance.uiStyle": "界面风格",
    "prefs.appearance.accentMode": "强调色",
    "prefs.appearance.accentTypelle": "跟随 Typelle 主题（默认）",
    "prefs.appearance.accentSystem": "跟随 Windows 系统",
    "prefs.appearance.darkThemeToggle": "当 Windows 处于深色模式时自动切换主题",
    "prefs.appearance.darkTheme": "深色主题",
    "prefs.appearance.themeHint": "在上方选择内置主题，切换主题不会修改您的文档内容。",
    "prefs.appearance.showOutline": "显示左侧导航栏",
    "prefs.appearance.showInspector": "显示右侧检查栏",
    "prefs.general.langSection": "语言",
    "prefs.general.uiLang": "界面语言",
    "prefs.general.shortcutsSection": "快捷键",
    "prefs.general.customShortcuts": "自定义快捷键…",
    "prefs.general.advancedSection": "高级设置",
    "prefs.general.debug": "开启调试模式（Ctrl+Alt+Shift+T 运行文件自检）",
    "prefs.general.offlineHint": "应用可离线使用，不发送遥测数据。请从原发布来源获取更新。更新或重置应用数据前请保存文档并导出备份。恢复与支持说明见“帮助”。",
    "shortcuts.title": "键盘快捷键",
    "shortcuts.reset": "恢复默认",
    "shortcuts.resetTitle": "将所有快捷键重置为默认",
    "shortcuts.closeTitle": "关闭键盘快捷键",
    "about.title": "关于",
    "about.closeTitle": "关闭关于",
    "about.subtitle": "面向 Windows 的离线 Markdown 写作应用。",
    "about.engine": "{product} 使用的 Markdown 编辑引擎。",
    "about.affiliation": "与 Typora 或 Obsidian 无隶属关系。",
    "about.version": "版本",
    "about.channel": "渠道",
    "about.userGuide": "使用指南",
    "about.saveSupportReport": "保存支持报告…",
    "about.contactSupport": "联系支持",
    "about.diagnostics": "诊断信息",
    "about.publisher": "发布者",
    "about.platform": "支持的 Windows",
    "about.dataTitle": "文档与数据",
    "about.dataText": "文档、偏好设置和恢复草稿保存在此设备上。{product} 不发送遥测数据。网页图片和外部链接在加载或打开时会连接到原网站。",
    "about.supportTitle": "更新与支持",
    "about.updateText": "请从提供安装包的来源获取更新。更新前请保存文件并导出文档备份。",
    "about.reportText": "支持报告包含版本、构建和运行环境信息，不包含文档正文、文件名或路径。",
    "about.copyVersion": "复制版本信息",
    "about.build": "构建时间（UTC）",
    "about.revision": "源码版本",
    "about.resources": "资源标识",
    "about.runtime": "运行环境",
    "about.package": "应用包",
    "about.file": "当前文件",
    "about.autosave": "本地草稿",
    "about.recovery": "恢复状态",
    "about.bridge": "Windows 集成",
    "licenses.title": "开源许可证",
    "licenses.intro": "{product} 使用以下开源组件。您可以离线查阅它们的原文许可证及随包声明。",
    "licenses.components": "组件",
    "licenses.source": "组件源码包",
    "licenses.document": "许可文档",
    "licenses.text": "许可证正文",
    "guide.title": "{product} 使用指南",
    "popover.wikiAria": "Wiki 链接编辑器",
    "popover.wikiTargetAria": "Wiki 链接目标",
    "popover.wikiAliasAria": "Wiki 链接别名",
    "popover.wikiApplyTitle": "应用 Wiki 链接",
    "popover.wikiUnlinkTitle": "移除 Wiki 链接",
    "popover.kbdAria": "按键编辑器",
    "popover.kbdTextAria": "按键文本",
    "popover.kbdApplyTitle": "应用按键",
    "popover.toTextTitle": "转为纯文本",
    "popover.refAria": "引用链接编辑器",
    "popover.refTextAria": "引用链接文本",
    "popover.refIdAria": "引用链接编号",
    "popover.refUrlAria": "引用链接网址",
    "popover.refTitleAria": "引用链接标题",
    "popover.refApplyTitle": "应用引用",
    "popover.refInlineTitle": "转为行内链接",
    "popover.unlinkTitle": "移除链接",
    "popover.fmAria": "Frontmatter 编辑器",
    "popover.fmFenceAria": "Frontmatter 分隔符",
    "popover.fmRawAria": "Frontmatter 原文内容",
    "popover.fmApplyTitle": "应用 Frontmatter",
    "popover.fmYamlTitle": "使用 YAML 分隔符",
    "popover.fmTomlTitle": "使用 TOML 分隔符",
    "popover.fmRemoveTitle": "移除 Frontmatter",
    "popover.fnAria": "脚注编辑器",
    "popover.fnLabelAria": "脚注标签",
    "popover.fnDefAria": "脚注内容",
    "popover.fnApplyTitle": "应用脚注",
    "popover.fnGotoTitle": "跳转到脚注定义",
    "popover.fnRemoveTitle": "移除脚注",
    "popover.calloutAria": "提示框编辑器",
    "popover.calloutKindAria": "提示框类型",
    "popover.calloutTitleAria": "提示框标题",
    "popover.calloutFoldAria": "提示框折叠状态",
    "popover.calloutBodyAria": "提示框正文",
    "popover.calloutApplyTitle": "应用提示框",
    "popover.calloutQuoteTitle": "转为普通引用",
    "popover.imageAria": "图片编辑器",
    "popover.imageAltAria": "图片替代文本",
    "popover.imageSrcAria": "图片地址",
    "popover.imageTitleAria": "图片标题",
    "popover.imageApplyTitle": "应用图片",
    "popover.imageRemoveTitle": "移除图片",
    "popover.codeToolbarAria": "代码块工具",
    "popover.codeLangAria": "代码语言",
    "popover.codeApplyTitle": "应用语言",
    "popover.codeCopyTitle": "复制代码",
    "popover.toParagraphTitle": "转为段落",
    "popover.mathAria": "公式编辑器",
    "popover.mathFormulaAria": "数学公式",
    "popover.mathApplyTitle": "应用公式",
    "popover.diagramAria": "图表编辑器",
    "popover.diagramLangAria": "图表语言",
    "popover.diagramSourceAria": "图表源码",
    "popover.diagramApplyTitle": "应用图表",
    "popover.diagramCodeTitle": "转为代码块",
    "popover.target": "目标",
    "popover.alias": "别名",
    "popover.apply": "应用",
    "popover.unlink": "取消链接",
    "popover.key": "按键",
    "popover.text": "文本",
    "popover.id": "编号",
    "popover.url": "网址",
    "popover.title": "标题",
    "popover.inline": "行内",
    "popover.fence": "分隔符",
    "popover.raw": "原文",
    "popover.remove": "移除",
    "popover.label": "标签",
    "popover.definition": "定义",
    "popover.goto": "跳转",
    "popover.kind": "类型",
    "popover.fold": "折叠",
    "popover.foldNone": "无",
    "popover.foldOpen": "展开",
    "popover.foldCollapsed": "折叠",
    "popover.body": "正文",
    "popover.quote": "引用",
    "popover.alt": "替代文本",
    "popover.source": "来源",
    "popover.lang": "语言",
    "popover.formula": "公式",
    "popover.code": "代码"
  };

  var COMMAND_ZH = {
    newDocument: { group: "文件", label: "新建" },
    openDocument: { group: "文件", label: "打开…" },
    reloadFromDisk: { group: "文件", label: "从磁盘重新加载" },
    saveDocument: { group: "文件", label: "保存" },
    saveDocumentAs: { group: "文件", label: "另存为…" },
    revealCurrentFile: { group: "文件", label: "打开文件位置" },
    copyCurrentFilePath: { group: "文件", label: "复制文件路径" },
    exportHtml: { group: "文件", label: "导出 HTML" },
    exportHtmlBare: { group: "文件", label: "导出 HTML（无样式）" },
    exportWord: { group: "文件", label: "Word 兼容 HTML (.doc)" },
    exportPlainText: { group: "文件", label: "导出纯文本" },
    copyMarkdown: { group: "文件", label: "复制为 Markdown" },
    copyHtml: { group: "文件", label: "复制为 HTML 代码" },
    copyPlainText: { group: "文件", label: "复制为纯文本" },
    shareDocument: { group: "文件", label: "共享文档" },
    exportWorkspaceBackup: { group: "文件", label: "导出文档备份…" },
    importWorkspaceBackup: { group: "文件", label: "导入文档备份…" },
    printDocument: { group: "文件", label: "打印" },
    clearRecentFiles: { group: "文件", label: "清除最近文件" },
    resetWorkspace: { group: "文件", label: "重置本地工作区" },
    insertToc: { group: "段落", label: "插入内容目录" },
    copyToc: { group: "段落", label: "复制内容目录" },
    refreshMath: { group: "段落", label: "刷新所有数学公式" },
    mathblock: { group: "段落", label: "公式块" },
    recentFiles: { group: "文件", label: "最近文件" },
    inlineMath: { group: "格式", label: "内联公式" },
    undo: { group: "编辑", label: "撤销" },
    redo: { group: "编辑", label: "重做" },
    bold: { group: "格式", label: "加粗" },
    italic: { group: "格式", label: "斜体" },
    strike: { group: "格式", label: "删除线" },
    code: { group: "格式", label: "行内代码" },
    mark: { group: "格式", label: "高亮" },
    underline: { group: "格式", label: "下划线" },
    superscript: { group: "格式", label: "上标" },
    subscript: { group: "格式", label: "下标" },
    clearFormat: { group: "格式", label: "清除样式" },
    pastePlainText: { group: "编辑", label: "粘贴为纯文本" },
    comment: { group: "格式", label: "注释" },
    link: { group: "段落", label: "超链接" },
    image: { group: "段落", label: "图像" },
    paragraph: { group: "段落", label: "段落" },
    h1: { group: "段落", label: "一级标题" },
    h2: { group: "段落", label: "二级标题" },
    h3: { group: "段落", label: "三级标题" },
    h4: { group: "段落", label: "四级标题" },
    h5: { group: "段落", label: "五级标题" },
    h6: { group: "段落", label: "六级标题" },
    headingLevelUp: { group: "段落", label: "提升标题级别" },
    headingLevelDown: { group: "段落", label: "降低标题级别" },
    quote: { group: "段落", label: "引用" },
    bullet: { group: "段落", label: "无序列表" },
    ordered: { group: "段落", label: "有序列表" },
    task: { group: "段落", label: "任务列表" },
    toggleTaskStatus: { group: "段落", label: "切换任务状态" },
    indentLines: { group: "段落", label: "增加缩进" },
    outdentLines: { group: "段落", label: "减少缩进" },
    table: { group: "段落", label: "表格" },
    codeblock: { group: "段落", label: "代码块" },
    callout: { group: "段落", label: "提示框" },
    footnote: { group: "段落", label: "脚注" },
    frontmatter: { group: "段落", label: "YAML Front Matter" },
    hr: { group: "段落", label: "水平分割线" },
    moveUp: { group: "段落", label: "上移该块" },
    moveDown: { group: "段落", label: "下移该块" },
    duplicate: { group: "段落", label: "创建副本" },
    deleteBlock: { group: "段落", label: "删除块" },
    find: { group: "编辑", label: "查找" },
    replace: { group: "编辑", label: "替换" },
    findNext: { group: "编辑", label: "查找下一个" },
    findPrevious: { group: "编辑", label: "查找上一个" },
    goToLine: { group: "编辑", label: "跳转到行" },
    palette: { group: "视图", label: "命令面板" },
    toggleTheme: { group: "主题", label: "切换深浅主题" },
    toggleUiStyle: { group: "视图", label: "切换界面风格 (Typora / Obsidian)" },
    typewriter: { group: "视图", label: "打字机模式" },
    fontLarger: { group: "视图", label: "放大文字" },
    fontSmaller: { group: "视图", label: "缩小文字" },
    fontReset: { group: "视图", label: "实际文字大小" },
    fullScreen: { group: "视图", label: "全屏" },
    shortcuts: { group: "帮助", label: "键盘快捷键" },
    focus: { group: "视图", label: "专注模式" },
    settings: { group: "文件", label: "偏好设置" },
    userGuide: { group: "帮助", label: "使用指南" },
    licenses: { group: "帮助", label: "开源许可证" },
    authorizeDocumentImages: { group: "帮助", label: "授权文档图片目录…" },
    supportReport: { group: "帮助", label: "保存支持报告…" },
    about: { group: "帮助", label: "关于" }
  };

  var MENU_ZH = {
    file: "文件", edit: "编辑", paragraph: "段落", format: "格式", view: "视图", themes: "主题", help: "帮助",
    "mode.write": "编辑模式", "mode.source": "源代码模式", "mode.read": "只读模式",
    "panel.outline": "左侧导航栏", "panel.inspector": "右侧检查栏",
    "theme.github": "GitHub（日间）", "theme.night": "Night（夜间）", "theme.newsprint": "Newsprint（报纸）", "theme.pixyll": "Pixyll（杂志）",
    "ui.typora": "Typora 风格", "ui.obsidian": "Obsidian 风格"
  };

  var DIALOG_I18N = {
    en: {
      ok: "OK",
      licenseNotices: "Third-party notices",
      licenseUnavailable: "License documents are unavailable in this installation. Reinstall from your distribution source to restore them.",
      versionCopied: "Version information copied",
      clipboardUnavailable: "Clipboard unavailable",
      channelPreview: "Preview",
      channelStable: "Stable",
      channelExperimental: "Experimental",
      channelDevelopment: "Development",
      modifiedSource: "Modified source",
      reportSaved: "Support report saved",
      reportIncomplete: "Support report could not be saved completely",
      reportCanceled: "Support report canceled",
      reportFailed: "Support report could not be saved",
      reportDownload: "Support report download started",
      reportSaving: "Saving support report…",
      aboutUntitled: "Untitled document",
      aboutDraftEmpty: "Empty",
      aboutDraftLocal: "local",
      aboutAvailable: "Available",
      aboutUnavailable: "Unavailable",
      aboutReady: "Ready",
      aboutRecovered: "Recovered invalid autosave",
      aboutMigrated: "Migrated welcome autosave",
      aboutStorageUnavailable: "Storage unavailable",
      cancel: "Cancel",
      save: "Save",
      discard: "Don't save",
      reset: "Reset",
      discardPrompt: "Do you want to save changes to this document? Unsaved changes will be lost if you don't save.",
      resetWorkspacePrompt: "Reset local workspace and discard the current document, settings, and recent files?",
      resetDraftPrompt: "Reset local draft? The welcome document will load on next launch.",
      wordExportPrompt: "This export contains HTML in a .doc file, not a native Word document. Layout and equations can change in Word. Check the exported file in the receiving app before sharing.",
      exportCompatHtml: "Export compatible HTML",
      linkPrompt: "Link URL",
      imageSourcePrompt: "Choose an image file or enter its address.",
      imageFileChoice: "Choose file…",
      imageAddressChoice: "Enter address…",
      imageAltPrompt: "Image alt text",
      imageUrlPrompt: "Image URL",
      goToLinePrompt: "Go to line (1-",
      shortcutRebindTitle: "Click to change shortcut",
      shortcutCapturing: "Press new shortcut… (Esc to cancel)",
      shortcutSearch: "Search keyboard shortcuts",
      shortcutSearchEmpty: "No matching shortcuts",
      shortcutClear: "Clear shortcut",
      shortcutUnassigned: "Unassigned",
      strictQuoteHint: "Strict mode: remove existing list marker first",
      strictListHint: "Strict mode: remove existing quote marker first",
      debugDisabledHint: "Debug mode is disabled (enable it in Preferences > General)",
      mathEnabledStatus: "Math enabled",
      draftResetStatus: "Local draft reset",
      draftResetFailedStatus: "Reset failed: storage unavailable",
      titleConfirm: "Confirm",
      titleSaveChanges: "Unsaved changes",
      titleResetWorkspace: "Reset local workspace",
      titleResetDraft: "Reset local draft",
      titleWordExport: "Word-compatible export",
      titleLink: "Insert link",
      titleImage: "Insert image",
      titleGoToLine: "Go to line",
      unsavedChangesTitle: "Unsaved file changes",
      savedChangesTitle: "No unsaved file changes",
      toggleOn: "On",
      toggleOff: "Off",
      paletteHint: "\u2191\u2193 Select \u00B7 Enter Run \u00B7 Esc Close",
      paletteCount: "{n} commands",
      paletteMatches: "{n} / {total} matches",
      outlineFilter: "Filter outline\u2026",
      blocksFilter: "Filter blocks\u2026",
      outlineFilterEmpty: "No matching items",
      shortcutCustomized: "Custom"
    },
    "zh-CN": {
      ok: "确定",
      licenseNotices: "第三方声明",
      licenseUnavailable: "此安装中缺少许可文档。请从原发布来源重新安装以恢复文档。",
      versionCopied: "版本信息已复制",
      clipboardUnavailable: "剪贴板不可用",
      channelPreview: "预览版",
      channelStable: "稳定版",
      channelExperimental: "实验版",
      channelDevelopment: "开发版",
      modifiedSource: "已修改源码",
      reportSaved: "支持报告已保存",
      reportIncomplete: "支持报告未能完整保存",
      reportCanceled: "已取消支持报告",
      reportFailed: "支持报告保存失败",
      reportDownload: "支持报告已开始下载",
      reportSaving: "正在保存支持报告…",
      aboutUntitled: "未命名文档",
      aboutDraftEmpty: "空",
      aboutDraftLocal: "本地",
      aboutAvailable: "可用",
      aboutUnavailable: "不可用",
      aboutReady: "就绪",
      aboutRecovered: "已恢复异常草稿",
      aboutMigrated: "已迁移欢迎文档草稿",
      aboutStorageUnavailable: "存储不可用",
      cancel: "取消",
      save: "保存",
      discard: "不保存",
      reset: "重置",
      discardPrompt: "是否保存对当前文档的更改？如果不保存，您的更改将会丢失。",
      resetWorkspacePrompt: "重置本地工作区并丢弃当前文档、设置和最近文件？",
      resetDraftPrompt: "重置本地草稿？下次启动将加载欢迎文档。",
      wordExportPrompt: "该导出生成的是包含 HTML 的 .doc 文件，并非原生 Word 文档。在 Word 中打开时排版和公式可能发生变化，分享前请先在目标应用中检查。",
      exportCompatHtml: "导出兼容 HTML",
      linkPrompt: "链接地址",
      imageSourcePrompt: "选择本地图片，或输入图片地址。",
      imageFileChoice: "选择文件…",
      imageAddressChoice: "输入地址…",
      imageAltPrompt: "图片替代文字",
      imageUrlPrompt: "图片地址",
      goToLinePrompt: "跳转到行（1-",
      shortcutRebindTitle: "点击修改快捷键",
      shortcutCapturing: "按下新的快捷键… (Esc 取消)",
      shortcutSearch: "查找键盘快捷键",
      shortcutSearchEmpty: "没有匹配的快捷键",
      shortcutClear: "清除快捷键",
      shortcutUnassigned: "未分配",
      strictQuoteHint: "严格模式：请先移除现有列表标记",
      strictListHint: "严格模式：请先移除现有引用标记",
      debugDisabledHint: "调试模式未开启（可在偏好设置 → 通用中开启）",
      mathEnabledStatus: "公式已开启",
      draftResetStatus: "本地草稿已重置",
      draftResetFailedStatus: "重置失败：存储不可用",
      titleConfirm: "确认",
      titleSaveChanges: "未保存的更改",
      titleResetWorkspace: "重置本地工作区",
      titleResetDraft: "重置本地草稿",
      titleWordExport: "Word 兼容导出",
      titleLink: "插入超链接",
      titleImage: "插入图像",
      titleGoToLine: "跳转到行",
      unsavedChangesTitle: "未保存的文件更改",
      savedChangesTitle: "没有未保存的更改",
      toggleOn: "开",
      toggleOff: "关",
      paletteHint: "\u2191\u2193 选择 \u00B7 Enter 执行 \u00B7 Esc 关闭",
      paletteCount: "{n} 条命令",
      paletteMatches: "{n} / {total} 条匹配",
      outlineFilter: "筛选大纲\u2026",
      blocksFilter: "筛选区块\u2026",
      outlineFilterEmpty: "没有匹配项",
      shortcutCustomized: "自定义"
    }
  };

  var CONTEXT_I18N = {
    en: {
      cut: "Cut",
      copy: "Copy",
      paste: "Paste",
      selectAll: "Select all",
      turnInto: "Turn into",
      table: "Table",
      rowAbove: "Insert row above",
      rowBelow: "Insert row below",
      colLeft: "Insert column left",
      colRight: "Insert column right",
      alignLeft: "Align left",
      alignCenter: "Align center",
      alignRight: "Align right",
      deleteRow: "Delete row",
      deleteCol: "Delete column",
      codeLanguage: "Code language…",
      copyCode: "Copy code",
      convertToText: "Convert to text",
      insertBlockBelow: "Insert block below",
      moveUp: "Move up",
      moveDown: "Move down",
      duplicate: "Duplicate",
      deleteBlock: "Delete",
      removeHeading: "Remove heading",
      toggleList: "Toggle list",
      removeQuote: "Remove quote",
      headingN: "Convert to heading ",
      paragraph: "Convert to paragraph",
      quote: "Convert to quote",
      bullet: "Convert to bullet list",
      ordered: "Convert to ordered list",
      codeblock: "Convert to code block",
      callout: "Convert to callout",
      openLink: "Open link",
      copyLink: "Copy link address",
      open: "Open",
      copyName: "Copy file name",
      copyText: "Copy text",
      copyValue: "Copy value",
      copyField: "Copy field",
      jumpTo: "Go to location",
      switchTab: "Switch tab"
    },
    "zh-CN": {
      cut: "剪切",
      copy: "复制",
      paste: "粘贴",
      selectAll: "全选",
      turnInto: "转换为",
      table: "表格",
      rowAbove: "在上方插入行",
      rowBelow: "在下方插入行",
      colLeft: "在左侧插入列",
      colRight: "在右侧插入列",
      alignLeft: "左对齐",
      alignCenter: "居中对齐",
      alignRight: "右对齐",
      deleteRow: "删除行",
      deleteCol: "删除列",
      codeLanguage: "代码语言…",
      copyCode: "复制代码",
      convertToText: "转为普通文本",
      insertBlockBelow: "在下方插入块",
      moveUp: "上移该块",
      moveDown: "下移该块",
      duplicate: "创建副本",
      deleteBlock: "删除",
      removeHeading: "取消标题",
      toggleList: "切换列表",
      removeQuote: "取消引用",
      headingN: "标题 ",
      paragraph: "段落",
      quote: "引用",
      bullet: "无序列表",
      ordered: "有序列表",
      codeblock: "代码块",
      callout: "提示框",
      openLink: "打开链接",
      copyLink: "复制链接地址",
      open: "打开",
      copyName: "复制文件名",
      copyText: "复制文本",
      copyValue: "复制值",
      copyField: "复制字段",
      jumpTo: "跳转到位置",
      switchTab: "切换标签页"
    }
  };

  var MENU_GLYPHS = {
    newDocument: "\uE8A5",
    openDocument: "\uE8E5",
    reloadFromDisk: "\uE72C",
    saveDocument: "\uE74E",
    saveAs: "\uE792",
    saveDocumentAs: "\uE792",
    revealLocation: "\uED25",
    revealCurrentFile: "\uED25",
    copyPath: "\uE8C8",
    copyCurrentFilePath: "\uE8C8",
    exportHtml: "\uEDE1",
    exportHtmlBare: "\uEDE1",
    exportWord: "\uE8A5",
    exportPlain: "\uE8A5",
    exportPlainText: "\uE8A5",
    copyMarkdown: "\uE8C8",
    copyHtml: "\uE943",
    copyPlain: "\uE8C8",
    copyPlainText: "\uE8C8",
    shareDocument: "\uE72D",
    exportBackup: "\uE74E",
    exportWorkspaceBackup: "\uE74E",
    importBackup: "\uE8E5",
    importWorkspaceBackup: "\uE8E5",
    print: "\uE749",
    printDocument: "\uE749",
    clearRecentFiles: "\uE74D",
    resetWorkspace: "\uE777",
    insertToc: "\uE8FD",
    copyToc: "\uE8C8",
    refreshMath: "\uE72C",
    mathblock: "\uE943",
    inlineMath: "\uE943",
    settings: "\uE713",
    undo: "\uE7A7",
    redo: "\uE7A6",
    cut: "\uE8C6",
    copy: "\uE8C8",
    paste: "\uE77F",
    pastePlainText: "\uE77F",
    selectAll: "\uE8B3",
    find: "\uE721",
    replace: "\uE8AC",
    findNext: "\uE70D",
    findPrevious: "\uE70E",
    goToLine: "\uE75F",
    bold: "\uE8DD",
    italic: "\uE8DB",
    underline: "\uE8DC",
    strike: "\uEDE0",
    mark: "\uE7E6",
    code: "\uE943",
    superscript: "\uE8D3",
    subscript: "\uE8D3",
    clearFormat: "\uE75C",
    comment: "\uE8BD",
    link: "\uE71B",
    openLink: "\uE8A7",
    copyLink: "\uE8C8",
    image: "\uEB9F",
    authorizeDocumentImages: "\uEB9F",
    table: "\uE80A",
    paragraph: "\uE8A5",
    h1: "\uE8D2",
    h2: "\uE8D2",
    h3: "\uE8D2",
    h4: "\uE8D2",
    h5: "\uE8D2",
    h6: "\uE8D2",
    headingLevelUp: "\uE70E",
    headingLevelDown: "\uE70D",
    quote: "\uE9B7",
    bullet: "\uE8FD",
    ordered: "\uE8FD",
    task: "\uE73A",
    toggleTaskStatus: "\uE73A",
    indentLines: "\uE8E4",
    outdentLines: "\uE8E3",
    callout: "\uE946",
    footnote: "\uE70B",
    frontmatter: "\uE8A5",
    hr: "\uE949",
    turnInto: "\uE8AB",
    codeblock: "\uE943",
    codeLanguage: "\uE943",
    copyCode: "\uE8C8",
    convertToText: "\uE8A5",
    insertBlockBelow: "\uE710",
    moveUp: "\uE70E",
    moveDown: "\uE70D",
    duplicate: "\uE8C8",
    deleteBlock: "\uE74D",
    removeHeading: "\uE894",
    toggleList: "\uE8FD",
    removeQuote: "\uE894",
    focus: "\uE740",
    typewriter: "\uE765",
    fullScreen: "\uE740",
    palette: "\uE756",
    toggleTheme: "\uE793",
    toggleUiStyle: "\uE790",
    fontLarger: "\uE8E8",
    fontSmaller: "\uE8E7",
    fontReset: "\uE8E9",
    shortcuts: "\uE765",
    userGuide: "\uE82D",
    about: "\uE946",
    licenses: "\uE8F1",
    supportReport: "\uE9D9",
    recentFiles: "\uE81C"
  };

  var GROUP_GLYPHS = {
    File: "\uE8A5",
    Edit: "\uE70F",
    Paragraph: "\uE8FD",
    Format: "\uE8D3",
    View: "\uE7B3",
    Themes: "\uE790",
    Help: "\uE946"
  };

  function commandGlyph(command) {
    if (!command) return "\uE756";
    return MENU_GLYPHS[command.id] || GROUP_GLYPHS[command.group] || "\uE756";
  }

  function contextText(key) {
    var lang = getUiLanguage();
    return (CONTEXT_I18N[lang] && CONTEXT_I18N[lang][key]) || CONTEXT_I18N.en[key] || key;
  }

  function getUiLanguage() {
    var setting = state.settings && state.settings.uiLang;
    if (setting === "zh-CN") return "zh-CN";
    if (setting === "auto") {
      var languages = window.navigator.languages || [];
      for (var index = 0; index < languages.length; index += 1) {
        var preferred = supportedUiLanguage(languages[index]);
        if (preferred) return preferred;
      }
      return supportedUiLanguage(window.navigator.language) || "en";
    }
    return "en";
  }

  function supportedUiLanguage(language) {
    if (/^zh(?:-|$)/i.test(language || "")) return "zh-CN";
    return /^en(?:-|$)/i.test(language || "") ? "en" : "";
  }

  function uiMarkupText(key) {
    return (getUiLanguage() === "zh-CN" && UI_I18N_ZH[key]) || UI_I18N_EN[key] || "";
  }

  function uiDialogText(key) {
    var lang = getUiLanguage();
    return (DIALOG_I18N[lang] && DIALOG_I18N[lang][key]) || DIALOG_I18N.en[key] || key;
  }


  function saveStatusText(key, values) {
    var translations = SAVE_STATUS_I18N[key];
    var template = translations ? (translations[getUiLanguage()] || translations.en) : uiDialogText(key);
    return values ? template.replace(/\{([a-z]+)\}/g, function (match, name) {
      return Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match;
    }) : template;
  }

  function setSaveStatus(key, detail, values) {
    state.saveStatus = { key: key, detail: detail, values: values };
    renderSaveStatus();
  }

  function renderSaveStatus() {
    var status = state.saveStatus;
    var text = saveStatusText(status.key, status.values);
    if (status.detail) text += (getUiLanguage() === "zh-CN" ? "：" : ": ") + status.detail;
    var changed = saveState.textContent !== text;
    if (changed) saveState.textContent = text;
    if (refreshSaveStatusTooltip() || changed) scheduleNativeShellSync();
  }

  function refreshSaveStatusTooltip() {
    var dirtyHint = uiDialogText(state.dirty ? "unsavedChangesTitle" : "savedChangesTitle");
    var text = saveState.textContent;
    var tooltip = text && text !== dirtyHint ? text + "\n" + dirtyHint : dirtyHint;
    if (saveState.getAttribute("title") === tooltip) return false;
    saveState.setAttribute("title", tooltip);
    return true;
  }

  function commandLabel(command) {
    if (!command) return "";
    if (getUiLanguage() === "zh-CN" && COMMAND_ZH[command.id]) return COMMAND_ZH[command.id].label;
    return command.label;
  }

  function commandGroup(command) {
    if (!command) return "";
    if (getUiLanguage() === "zh-CN" && COMMAND_ZH[command.id]) return COMMAND_ZH[command.id].group;
    return command.group;
  }

  function commandShortcutText(command) {
    if (!command) return "";
    var customMap = state.settings && state.settings.shortcuts;
    if (customMap && Object.prototype.hasOwnProperty.call(customMap, command.id)) return customMap[command.id];
    return command.shortcut || "";
  }

  function applyUiLanguage() {
    var isZh = getUiLanguage() === "zh-CN";
    document.documentElement.lang = isZh ? "zh-CN" : "en";
    var nodes = document.querySelectorAll("[data-i18n], [data-i18n-title], [data-i18n-placeholder], [data-i18n-aria]");
    Array.prototype.forEach.call(nodes, function (node) {
      var textKey = node.getAttribute("data-i18n");
      if (textKey) {
        if (!Object.prototype.hasOwnProperty.call(UI_I18N_EN, textKey)) UI_I18N_EN[textKey] = node.textContent;
        var message = isZh && UI_I18N_ZH[textKey] ? UI_I18N_ZH[textKey] : UI_I18N_EN[textKey];
        node.textContent = message.replace("{product}", function () { return PRODUCT_NAME; });
      }
      var titleKey = node.getAttribute("data-i18n-title");
      if (titleKey) {
        if (!Object.prototype.hasOwnProperty.call(UI_I18N_EN, titleKey)) UI_I18N_EN[titleKey] = node.getAttribute("title") || "";
        node.setAttribute("title", isZh && UI_I18N_ZH[titleKey] ? UI_I18N_ZH[titleKey] : UI_I18N_EN[titleKey]);
      }
      var phKey = node.getAttribute("data-i18n-placeholder");
      if (phKey) {
        if (!Object.prototype.hasOwnProperty.call(UI_I18N_EN, phKey)) UI_I18N_EN[phKey] = node.getAttribute("placeholder") || "";
        node.setAttribute("placeholder", isZh && UI_I18N_ZH[phKey] ? UI_I18N_ZH[phKey] : UI_I18N_EN[phKey]);
      }
      var ariaKey = node.getAttribute("data-i18n-aria");
      if (ariaKey) {
        if (!Object.prototype.hasOwnProperty.call(UI_I18N_EN, ariaKey)) UI_I18N_EN[ariaKey] = node.getAttribute("aria-label") || "";
        node.setAttribute("aria-label", isZh && UI_I18N_ZH[ariaKey] ? UI_I18N_ZH[ariaKey] : UI_I18N_EN[ariaKey]);
      }
    });
    buildMenuBar();
    if (shortcutsModal && !shortcutsModal.classList.contains("hidden")) renderShortcutsList();
    if (commandPalette && !commandPalette.classList.contains("hidden")) renderCommandList();
    if (state.lastParse) renderDocumentPanels(state.lastParse);
    if (state.recentDocuments) renderRecentDocuments();
    if (typeof updateStats === "function" && input) updateStats();
    if (typeof updateCursor === "function" && input) updateCursor();
    if (matchStatus && searchInput) {
      var matchPattern = createSearchPattern(searchInput.value);
      if (matchPattern.error) matchStatus.textContent = matchPattern.error;
      else if (state.matchIndex >= 0 && state.matches.length) {
        matchStatus.textContent = (state.matchIndex + 1) + " / " + state.matches.length + (isZh ? " 个匹配" : " matches");
      } else {
        matchStatus.textContent = (state.matches ? state.matches.length : 0) + (isZh ? " 个匹配" : " matches");
      }
    }
    if (typeof updateDirtyState === "function" && docTitle && saveState) updateDirtyState();
    renderSaveStatus();
    scheduleNativeShellSync();
    refreshNativeProductInfo();
  }

  function installWebViewCompatibility() {
    var elementProto = window.Element && window.Element.prototype;
    var nodeProto = window.Node && window.Node.prototype;
    var tokenListProto = window.DOMTokenList && window.DOMTokenList.prototype;
    var nodeListProto = window.NodeList && window.NodeList.prototype;
    var htmlCollectionProto = window.HTMLCollection && window.HTMLCollection.prototype;

    if (window.NodeList && nodeListProto && !nodeListProto.forEach) {
      nodeListProto.forEach = Array.prototype.forEach;
    }
    if (window.HTMLCollection && htmlCollectionProto && !htmlCollectionProto.forEach) {
      htmlCollectionProto.forEach = Array.prototype.forEach;
    }
    if (!Array.prototype.find) {
      Array.prototype.find = function (predicate, thisArg) {
        if (this == null) throw new TypeError("Array.prototype.find called on null or undefined");
        if (typeof predicate !== "function") throw new TypeError("predicate must be a function");
        var list = Object(this);
        var length = list.length >>> 0;
        for (var index = 0; index < length; index += 1) {
          var value = list[index];
          if (predicate.call(thisArg, value, index, list)) return value;
        }
        return undefined;
      };
    }
    if (!String.prototype.startsWith) {
      String.prototype.startsWith = function (search, position) {
        var start = position || 0;
        return String(this).substr(start, String(search).length) === String(search);
      };
    }
    if (!String.prototype.endsWith) {
      String.prototype.endsWith = function (search, length) {
        var value = String(this);
        var text = String(search);
        var end = length == null || length > value.length ? value.length : length;
        return value.substring(end - text.length, end) === text;
      };
    }
    if (!String.prototype.repeat) {
      String.prototype.repeat = function (count) {
        var value = String(this);
        var result = "";
        var times = Math.max(0, Number(count) || 0);
        while (times > 0) {
          if (times % 2 === 1) result += value;
          if (times > 1) value += value;
          times = Math.floor(times / 2);
        }
        return result;
      };
    }
    if (elementProto && !elementProto.matches) {
      elementProto.matches = elementProto.msMatchesSelector ||
        elementProto.webkitMatchesSelector ||
        function (selector) {
          var node = this;
          var matches = (node.document || node.ownerDocument).querySelectorAll(selector);
          var index = 0;
          while (matches[index] && matches[index] !== node) index += 1;
          return Boolean(matches[index]);
        };
    }
    if (elementProto && !elementProto.closest) {
      elementProto.closest = function (selector) {
        var node = this;
        while (node && node.nodeType === 1) {
          if (node.matches(selector)) return node;
          node = node.parentElement || node.parentNode;
        }
        return null;
      };
    }
    if (nodeProto && !nodeProto.remove) {
      nodeProto.remove = function () {
        if (this.parentNode) this.parentNode.removeChild(this);
      };
    }
    if (tokenListProto) {
      var originalAdd = tokenListProto.add;
      var originalRemove = tokenListProto.remove;
      var originalToggle = tokenListProto.toggle;
      tokenListProto.add = function () {
        for (var index = 0; index < arguments.length; index += 1) {
          originalAdd.call(this, arguments[index]);
        }
      };
      tokenListProto.remove = function () {
        for (var index = 0; index < arguments.length; index += 1) {
          originalRemove.call(this, arguments[index]);
        }
      };
      tokenListProto.toggle = function (token, force) {
        if (arguments.length > 1) {
          if (force) {
            this.add(token);
            return true;
          }
          this.remove(token);
          return false;
        }
        return originalToggle.call(this, token);
      };
    }
  }

  var EMOJI_MAP = {
    smile: "\u{1F604}", laugh: "\u{1F606}", wink: "\u{1F609}", blush: "\u{1F60A}",
    smiley: "\u{1F603}", relaxed: "\u263A", grin: "\u{1F601}", satisfied: "\u{1F60C}",
    heart_eyes: "\u{1F60D}", kissing_heart: "\u{1F618}", thinking: "\u{1F914}",
    neutral_face: "\u{1F610}", expressionless: "\u{1F611}", no_mouth: "\u{1F636}",
    smirk: "\u{1F60F}", unamused: "\u{1F612}", sweat: "\u{1F613}",
    disappointed: "\u{1F61E}", weary: "\u{1F629}", cry: "\u{1F622}", sob: "\u{1F62D}",
    angry: "\u{1F620}", rage: "\u{1F621}", sleeping: "\u{1F634}", mask: "\u{1F637}",
    sunglasses: "\u{1F60E}", confused: "\u{1F615}", astonished: "\u{1F632}",
    scream: "\u{1F631}", tada: "\u{1F389}", fire: "\u{1F525}", star: "\u2B50",
    sparkles: "\u2728", heart: "\u2764", broken_heart: "\u{1F494}", check_mark: "\u2713",
    clap: "\u{1F44F}", thumbsup: "\u{1F44D}", thumbsdown: "\u{1F44E}", ok_hand: "\u{1F44C}",
    pray: "\u{1F64F}", muscle: "\u{1F4AA}", point_right: "\u{1F449}", wave: "\u{1F44B}",
    bulb: "\u{1F4A1}", warning: "\u26A0", zap: "\u26A1", rocket: "\u{1F680}",
    calendar: "\u{1F4C5}", email: "\u2709", phone: "\u260E", book: "\u{1F4D6}",
    memo: "\u{1F4DD}", pencil: "\u270E", scissors: "\u2702", lock: "\u{1F512}",
    key: "\u{1F511}", mag: "\u{1F50D}", link: "\u{1F517}", pushpin: "\u{1F4CC}",
  };

  function expandEmojiBeforeCaret() {
    var settings = state.settings;
    if (!settings || settings.emoji === false) return false;
    var pos = input.selectionStart;
    if (pos < 2 || input.selectionStart !== input.selectionEnd) return false;
    if (input.value.charAt(pos - 1) !== ":") return false;
    var start = input.value.lastIndexOf(":", pos - 2);
    if (start === -1) return false;
    var name = input.value.slice(start + 1, pos - 1);
    if (!/^[a-z_0-9]+$/.test(name)) return false;
    var emoji = EMOJI_MAP[name];
    if (!emoji) return false;
    input.value = input.value.slice(0, start) + emoji + input.value.slice(pos);
    var caret = start + emoji.length;
    input.setSelectionRange(caret, caret);
    return true;
  }

  function handleEmojiInput() {
    if (sourceEditorCore && sourceEditorCore.isComposing()) return;
    if (input.value.charAt(input.selectionStart - 1) !== ":" || sourceCodeRegion()) return;
    if (expandEmojiBeforeCaret()) {
      refreshSourceInput();
      scheduleSave();
    }
  }

  function handleSmartyInput(event) {
    if (sourceEditorCore && sourceEditorCore.isComposing(event)) return;
    var settings = state.settings;
    if (!settings || settings.smartyMode === "off") return;
    var ch = event && event.data;
    if (!ch || ch.length !== 1 || !/^["'-]$/.test(ch)) return;
    if (sourceCodeRegion()) return;
    var pos = input.selectionStart;
    if (pos < 1) return;
    var before = input.value.slice(0, pos);
    var after = input.value.slice(pos);
    if ((ch === '"' || ch === "'") && settings.smartQuotes) {
      var prev = before.slice(0, -1);
      var opening = !prev.trim() || /[\s([{>-]/.test(prev.slice(-1));
      var replacement = ch;
      if (ch === '"') {
        if (settings.quoteDouble !== "straight") replacement = opening ? "\u201C" : "\u201D";
      } else if (settings.quoteSingle !== "straight") {
        replacement = opening ? "\u2018" : "\u2019";
      }
      if (replacement !== ch) {
        input.value = prev + replacement + after;
        input.setSelectionRange(pos, pos);
        refreshSourceInput();
        scheduleSave();
      }
      return;
    }
    if (ch === "-" && settings.smartDashes) {
      var dashes = /(-{1,2})$/.exec(before.slice(0, -1));
      if (dashes) {
        var dash = dashes[1].length === 2 ? "\u2014" : "\u2013";
        var cut = dashes[1].length + 1;
        input.value = before.slice(0, before.length - cut) + dash + after;
        input.setSelectionRange(before.length - dashes[1].length, before.length - dashes[1].length);
        refreshSourceInput();
        scheduleSave();
      }
    }
  }

  function handleSourceCopyCut(event) {
    if (!(state.settings && state.settings.copyLine)) return;
    if (input.selectionStart !== input.selectionEnd) return;
    var pos = input.selectionStart;
    var value = input.value;
    var lineStart = value.lastIndexOf("\n", pos - 1) + 1;
    var lineEnd = value.indexOf("\n", pos);
    if (lineEnd === -1) lineEnd = value.length;
    if (event.type === "cut") {
      var removeEnd = lineEnd < value.length ? lineEnd + 1 : lineEnd;
      input.value = value.slice(0, lineStart) + value.slice(removeEnd);
      input.setSelectionRange(lineStart, lineStart);
      updateAll();
      scheduleSave();
    }
    if (event.clipboardData) {
      event.clipboardData.setData("text/plain", value.slice(lineStart, lineEnd) + "\n");
      event.preventDefault();
    }
  }

  function handleMarkdownCopy(event) {
    if (!(state.settings && state.settings.copyMarkdown)) return;
    if (state.mode !== "write" && state.mode !== "read") return;
    var selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return;
    var range = selection.getRangeAt(0);
    if (!preview.contains(range.commonAncestorContainer)) return;
    var holder = document.createElement("div");
    holder.appendChild(range.cloneContents());
    var markdown = htmlToMarkdown(holder.innerHTML);
    if (!markdown || !markdown.trim()) return;
    if (event.clipboardData) {
      event.clipboardData.setData("text/plain", markdown);
      event.preventDefault();
    }
  }

  var controlKeyDown = false;

  function rememberControlKey(event) {
    controlKeyDown = event.ctrlKey;
  }

  function handleCtrlWheel(event) {
    if (!event.ctrlKey) return;
    event.preventDefault();
    // Touchpad pinch can report Ctrl+wheel without a keyboard modifier.
    if (!controlKeyDown || !state.settings || !state.settings.ctrlWheelZoom || !event.deltaY) return;
    var current = clampNumber(state.settings.zoom, 50, 300, 100);
    var next = event.deltaY < 0 ? current + 10 : current - 10;
    updateSetting("zoom", clampNumber(next, 50, 300, 100));
  }

  function refreshOsTheme() {
    var detected = null;
    try {
      var media = window.matchMedia("(prefers-color-scheme: dark)");
      if (media) detected = media.matches === true ? "dark" : "light";
    } catch (error) { /* matchMedia unavailable */ }
    if (detected !== null) {
      state.osDark = detected === "dark";
      applyShellState();
      invalidateDiagramRenders();
      renderDiagramsInPreview();
    }
    if (hasNativeBridge()) {
      callNativeBridge("getOsTheme").then(function (result) {
        if (result && result.theme) {
          state.osDark = result.theme === "dark";
          applyShellState();
          invalidateDiagramRenders();
          renderDiagramsInPreview();
        }
      }).catch(function () { /* host may refuse */ });
    }
  }

  function exportHtmlBare() {
    return preparePortableHtmlExport(true).then(function (html) {
      return saveExportText(docTitle.value || "document", html, ".html", "HTML without styles");
    }).catch(function (error) { setSaveStatus("exportFailed", error.message); });
  }

  function exportWord() {
    return confirmDialog(uiDialogText("wordExportPrompt"), uiDialogText("exportCompatHtml"), uiDialogText("titleWordExport")).then(function (accepted) {
      if (!accepted) return;
      return preparePortableHtmlExport(false).then(function (html) {
        html = html.replace("<html ", "<html xmlns:w=\"urn:schemas-microsoft-com:office:word\" ");
        return saveExportText(docTitle.value || "document", html, ".doc", "Word-compatible HTML");
      });
    }).catch(function (error) { setSaveStatus("exportFailed", error.message); });
  }

  function saveExportText(title, text, ext, label) {
    if (hasNativeBridge()) {
      return callNativeBridge("saveExport", { title: title, text: text, ext: ext, label: label, inDocs: state.settings && state.settings.exportDirMode === "docs" }).then(function (result) {
        if (!result || result.canceled) return false;
        if (result.complete !== true) {
          setSaveStatus("exportIncomplete");
          return false;
        }
        setSaveStatus("exported");
        if (state.settings && state.settings.exportReveal) {
          callNativeBridge("revealLastExport").catch(function () { /* host may refuse */ });
        }
        return true;
      }).catch(function (error) {
        setSaveStatus("exportFailed", error.message);
        return false;
      });
    }
    download(title, ext.replace(".", ""), text, ext === ".doc" ? "application/msword" : "text/html");
    setSaveStatus("downloadStarted");
    return Promise.resolve(false);
  }

  function applyLaunchOption() {
    if (windowMatch) return;
    if (!(state.settings && state.settings.launch === "reopen")) return;
    var hasDraft;
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      hasDraft = Boolean(raw && JSON.parse(raw).markdown);
    } catch (error) {
      hasDraft = false;
    }
    if (hasDraft || !state.recentDocuments.length || !hasNativeBridge()) return;
    var first = state.recentDocuments[0];
    callNativeBridge("openRecentMarkdown", { token: first.token }).then(function (result) {
      if (!result || result.canceled) return;
      return applyImportedMarkdown(result.markdown || "", result.fileName || first.fileName, {
        token: result.token || first.token,
        requestId: result.requestId || "",
      }).then(function (opened) {
        if (opened) setSaveStatus("lastDocumentReopened");
      });
    }).catch(function () { /* host may refuse */ });
  }

  function init() {
    var stored = loadStored();
    state.storageDiagnostic = stored.__storageDiagnostic || storageDiagnostic("ready", "Autosave ready");
    var hasStoredMarkdown = Object.prototype.hasOwnProperty.call(stored, "markdown");
    var hasStoredTitle = Object.prototype.hasOwnProperty.call(stored, "title");
    var storedMarkdown = hasStoredMarkdown ? String(stored.markdown || "") : "";
    var storedTitle = hasStoredTitle ? String(stored.title || "") : "";
    var migratedLegacyDefault = false;
    if (hasStoredMarkdown && hasStoredTitle && isLegacyDefaultDocument(storedMarkdown, storedTitle)) {
      hasStoredMarkdown = false;
      hasStoredTitle = false;
      migratedLegacyDefault = true;
      state.storageDiagnostic = storageDiagnostic("migrated", "Migrated legacy welcome autosave");
    }
    input.value = hasStoredMarkdown ? storedMarkdown : DEFAULT_MARKDOWN;
    Object.keys(stored.imageResources || {}).forEach(function (source) {
      var data = stored.imageResources[source];
      if (typeof data === "string" && /^data:image\//i.test(data)) documentImageResources[source] = data;
    });
    docTitle.value = hasStoredTitle ? storedTitle : DEFAULT_TITLE;
    state.theme = normalizeStoredTheme(stored.theme);
    state.uiStyle = stored.uiStyle === "obsidian" ? "obsidian" : "typora";
    state.mode = stored.mode === "split" ? "source" : (stored.mode || "write");
    state.focus = Boolean(stored.focus);
    // Settings v2: LaTeX delimiters (\( \) and \[ \]) are now default-on. v1
    // saves persisted latexDelims:false as the old default rather than a user
    // choice, so migrate once; the setting still works afterwards.
    if (!stored.settingsVersion) {
      if (!stored.settings || typeof stored.settings !== "object") stored.settings = {};
      stored.settings.latexDelims = true;
      stored.settingsVersion = 2;
    }
    state.settings = normalizeSettings(stored.settings);
    state.currentFileName = stored.fileName || "";
    state.nativeFileBound = false;
    state.reloadFileToken = state.currentFileName && typeof stored.reloadFileToken === "string" ? stored.reloadFileToken : "";
    var currentSignature = documentSignature();
    var persistedSignature = migratedLegacyDefault
      ? currentSignature : restorePersistedSignature(stored.lastPersistedSignature, currentSignature);
    state.lastPersistedSignature = persistedSignature === null ? currentSignature : persistedSignature;
    state.requiresFileSave = Boolean(stored.requiresFileSave || persistedSignature === null);
    state.recentDocuments = normalizeRecentDocuments(stored.recentDocuments);
    if (multiWindow) {
      lastPreferences = JSON.stringify(sharedPreferences());
      lastRecents = JSON.stringify(state.recentDocuments);
      window.addEventListener("storage", function (event) {
        if (event.key === RECENTS_KEY) refreshWindowRecents();
      });
      window.addEventListener("focus", refreshWindowRecents);
    }
    applyShellState();
    applyUiLanguage();
    bindEvents();
    handleHostResize();
    cacheExportKatexCss();
    updateSettingsControls();
    renderSlashMenu("");
    renderTablePicker();
    updateAll();
    updateDirtyState();
    pushHistory("init", true);
    if (state.storageDiagnostic.status === "recovered") {
      setSaveStatus("autosaveRecovered");
    } else if (state.storageDiagnostic.status === "unavailable") {
      setSaveStatus("storageUnavailable");
    }
    refreshOsTheme();
    applyLaunchOption();
  }

  function bindEvents() {
    initializeEditorCore();
    input.addEventListener("input", function () {
      if (sourceEditorCore && sourceEditorCore.isComposing()) return;
      state.referenceEdits = {};
      refreshSourceInput();
      scheduleSave();
      updateSlash();
      queueHistory("source");
    });
    input.addEventListener("scroll", syncPreviewScroll);
    input.addEventListener("select", function () {
      updateCursor(true);
      updateSelectionTools();
      captureNativeShellSelection();
    });
    input.addEventListener("keyup", function () {
      updateCursor(true);
      updateSelectionTools();
      updateSlash();
    });
    input.addEventListener("click", function () {
      updateCursor(true);
      updateSelectionTools();
      closeMenusExcept();
    });
    input.addEventListener("keydown", handleSourceCodeKey);
    input.addEventListener("keydown", handleSourceAutoPair);
    input.addEventListener("keydown", handleKeydown);
    input.addEventListener("paste", handlePaste);
    input.addEventListener("drop", handleDrop);
    input.addEventListener("dragover", function (event) {
      event.preventDefault();
    });
    input.addEventListener("input", handleSmartyInput);
    input.addEventListener("input", handleEmojiInput);
    input.addEventListener("copy", handleSourceCopyCut);
    input.addEventListener("cut", handleSourceCopyCut);
    document.addEventListener("copy", handleMarkdownCopy);
    window.addEventListener("keydown", rememberControlKey, true);
    window.addEventListener("keyup", rememberControlKey, true);
    window.addEventListener("blur", function () { controlKeyDown = false; });
    document.addEventListener("wheel", handleCtrlWheel, { passive: false });
    document.addEventListener("selectionchange", handleSelectionChange);
    shortcutsList.addEventListener("click", function (event) {
      var button = event.target && event.target.closest ? event.target.closest(".shortcut-rebind") : null;
      if (!button) return;
      beginShortcutCapture(button.getAttribute("data-shortcut-id"));
    });
    document.addEventListener("keydown", handleShortcutCaptureKeydown, true);
    document.addEventListener("keydown", handleShortcutOverride, true);

    preview.addEventListener("scroll", syncSourceScroll);
    preview.addEventListener("input", handleVisualInput);
    preview.addEventListener("blur", handleVisualBlur);
    preview.addEventListener("blur", captureNativeShellSelection);
    input.addEventListener("blur", captureNativeShellSelection);
    preview.addEventListener("keydown", handleVisualKeydown);
    preview.addEventListener("click", updateVisualCodeToolbar);
    preview.addEventListener("keyup", function (event) {
      if (event.key === "Shift" || event.key === "Control" || event.key === "Alt" || event.key === "Meta") return;
      queueTypewriterScroll();
    });
    preview.addEventListener("mouseup", queueTypewriterScroll);
    preview.addEventListener("paste", handleVisualPaste);
    preview.addEventListener("mouseup", updateVisualInlineToolbar);
    // A click bursts several intermediate selectionchanges; committing the raw
    // view on one of those transients leaves a stale cooldown that blocks the
    // settled caret from ever rawifying. Hold the handler while the button is
    // down and judge the settled selection on mouseup (Typora rawifies on
    // every re-entry, keyboard included).
    preview.addEventListener("mousedown", function () {
      state.sourceClickSelecting = true;
      state.sourceInlineCooldown = null;
    });
    preview.addEventListener("keydown", function () {
      state.sourceInlineCooldown = null;
    }, true);
    document.addEventListener("mouseup", function () {
      if (!state.sourceClickSelecting) return;
      state.sourceClickSelecting = false;
      // let the browser's final caret placement land first
      window.setTimeout(function () {
        handleSelectionChange();
      }, 0);
    });
    (preview.parentElement || preview).addEventListener("contextmenu", handleVisualContextMenu);
    (preview.parentElement || preview).addEventListener("scroll", function () {
      if (nativeShell.enabled && nativeShell.inlineToolbarVisible) hideVisualInlineToolbar();
    });
    (input.parentElement || input).addEventListener("contextmenu", handleSourceContextMenu);
    document.addEventListener("contextmenu", handleDocumentContextMenuGuard);
    preview.addEventListener("keyup", updateVisualInlineToolbar);
    preview.addEventListener("click", function (event) {
      if (handleExternalLinkClick(event)) return;
      if (handleCalloutFoldToggle(event)) return;
      if (handlePreviewSourceClick(event)) return;
      if (handleTaskCheckToggle(event)) return;
      if (handleVisualFrontmatterClick(event)) return;
      if (handleVisualFootnoteClick(event)) return;
      if (handleVisualReferenceClick(event)) return;
      if (handleVisualWikiClick(event)) return;
      if (handleVisualKbdClick(event)) return;
      if (handleVisualImageClick(event)) return;
      if (handleVisualMathClick(event)) return;
      if (handleVisualDiagramClick(event)) return;
      if (handleVisualCalloutClick(event)) return;
      closeMenusExcept();
      hideVisualFrontmatterPopover();
      hideVisualFootnotePopover();
      hideVisualCalloutPopover();
      hideVisualImagePopover();
      hideVisualReferencePopover();
      hideVisualWikiPopover();
      hideVisualKbdPopover();
      hideVisualMathPopover();
      hideVisualDiagramPopover();
      window.setTimeout(updateVisualInlineToolbar, 0);
    });
    visualInlineToolbar.addEventListener("mousedown", function (event) {
      event.preventDefault();
    });
    visualInlineToolbar.addEventListener("click", handleVisualInlineAction);
    visualBlockToolbar.addEventListener("mousedown", function (event) {
      event.preventDefault();
    });
    visualBlockToolbar.addEventListener("click", handleVisualBlockAction);
    visualTableToolbar.addEventListener("mousedown", function (event) {
      event.preventDefault();
    });
    visualTableToolbar.addEventListener("click", handleVisualTableAction);
    visualWikiPopover.addEventListener("mousedown", function (event) {
      event.stopPropagation();
    });
    visualWikiPopover.addEventListener("click", handleVisualWikiAction);
    visualWikiTarget.addEventListener("keydown", handleVisualWikiKeydown);
    visualWikiAlias.addEventListener("keydown", handleVisualWikiKeydown);
    visualKbdPopover.addEventListener("mousedown", function (event) {
      event.stopPropagation();
    });
    visualKbdPopover.addEventListener("click", handleVisualKbdAction);
    visualKbdText.addEventListener("keydown", handleVisualKbdKeydown);
    visualReferencePopover.addEventListener("mousedown", function (event) {
      event.stopPropagation();
    });
    visualReferencePopover.addEventListener("click", handleVisualReferenceAction);
    visualReferenceText.addEventListener("keydown", handleVisualReferenceKeydown);
    visualReferenceId.addEventListener("keydown", handleVisualReferenceKeydown);
    visualReferenceHref.addEventListener("keydown", handleVisualReferenceKeydown);
    visualReferenceTitle.addEventListener("keydown", handleVisualReferenceKeydown);
    visualFrontmatterPopover.addEventListener("mousedown", function (event) {
      event.stopPropagation();
    });
    visualFrontmatterPopover.addEventListener("click", handleVisualFrontmatterAction);
    visualFrontmatterFence.addEventListener("keydown", handleVisualFrontmatterKeydown);
    visualFrontmatterRaw.addEventListener("keydown", handleVisualFrontmatterKeydown);
    visualFootnotePopover.addEventListener("mousedown", function (event) {
      event.stopPropagation();
    });
    visualFootnotePopover.addEventListener("click", handleVisualFootnoteAction);
    visualFootnoteLabel.addEventListener("keydown", handleVisualFootnoteKeydown);
    visualFootnoteText.addEventListener("keydown", handleVisualFootnoteKeydown);
    visualCalloutPopover.addEventListener("mousedown", function (event) {
      event.stopPropagation();
    });
    visualCalloutPopover.addEventListener("click", handleVisualCalloutAction);
    visualCalloutKind.addEventListener("keydown", handleVisualCalloutKeydown);
    visualCalloutTitle.addEventListener("keydown", handleVisualCalloutKeydown);
    visualCalloutFold.addEventListener("keydown", handleVisualCalloutKeydown);
    visualCalloutBody.addEventListener("keydown", handleVisualCalloutKeydown);
    visualImagePopover.addEventListener("mousedown", function (event) {
      event.stopPropagation();
    });
    visualImagePopover.addEventListener("click", handleVisualImageAction);
    visualImageAlt.addEventListener("keydown", handleVisualImageKeydown);
    visualImageSrc.addEventListener("keydown", handleVisualImageKeydown);
    visualImageTitle.addEventListener("keydown", handleVisualImageKeydown);
    visualCodeToolbar.addEventListener("mousedown", function (event) {
      state.visualCodeSelection = window.EditorCore.selection.capture(preview) || state.visualCodeSelection;
      if (event.target.closest("button")) event.preventDefault();
    });
    visualCodeToolbar.addEventListener("click", handleVisualCodeAction);
    visualCodeLang.addEventListener("keydown", handleVisualCodeKeydown);
    visualMathPopover.addEventListener("mousedown", function (event) {
      event.stopPropagation();
    });
    visualMathPopover.addEventListener("click", handleVisualMathAction);
    visualMathSource.addEventListener("keydown", handleVisualMathKeydown);
    visualDiagramPopover.addEventListener("mousedown", function (event) {
      event.stopPropagation();
    });
    visualDiagramPopover.addEventListener("click", handleVisualDiagramAction);
    visualDiagramLang.addEventListener("keydown", handleVisualDiagramKeydown);
    visualDiagramSource.addEventListener("keydown", handleVisualDiagramKeydown);

    docTitle.addEventListener("input", function () {
      scheduleSave();
      queueHistory("title");
    });
    docTitle.addEventListener("keydown", handleAppShortcut);
    document.querySelectorAll("[data-command]").forEach(function (button) {
      if (menubarRoot && menubarRoot.contains(button)) return;
      button.addEventListener("click", function () {
        dispatchCommand(button.getAttribute("data-command"));
      });
    });
    document.querySelectorAll("button[data-mode]").forEach(function (button) {
      if (menubarRoot && menubarRoot.contains(button)) return;
      button.addEventListener("click", function () {
        setMode(button.getAttribute("data-mode"));
      });
    });
    document.querySelectorAll("[data-panel]").forEach(function (button) {
      button.addEventListener("click", function () {
        var panel = button.getAttribute("data-panel");
        if (state.settings && state.settings.outlineCollapse !== false &&
          button.classList.contains("active")) {
          setSidePanelOpen("outline", false);
          return;
        }
        setPanel(panel);
      });
    });

    document.getElementById("paletteBtn").addEventListener("click", openCommandPalette);
    document.getElementById("focusBtn").addEventListener("click", toggleFocus);
    document.getElementById("themeBtn").addEventListener("click", toggleTheme);
    document.getElementById("ribbonFilesBtn").addEventListener("click", function () {
      toggleSidePanel("outline");
    });
    document.getElementById("ribbonSearchBtn").addEventListener("click", focusSearch);
    document.getElementById("ribbonSettingsBtn").addEventListener("click", openSettings);
    recentClearBtn.addEventListener("click", clearRecentDocuments);
    fileInput.addEventListener("change", handleImport);
    backupInput.addEventListener("change", handleBackupImport);
    document.addEventListener("keydown", handleDebugShortcut);

    settingsFontSize.addEventListener("input", function () {
      if (state.settings) state.settings.fontAuto = false;
      updateSetting("fontSize", Number(settingsFontSize.value));
    });
    settingsLineWidth.addEventListener("input", function () {
      updateSetting("lineWidth", Number(settingsLineWidth.value));
    });
    settingsSpellcheck.addEventListener("change", function () {
      updateSetting("spellcheck", settingsSpellcheck.checked);
    });
    settingsShowOutline.addEventListener("change", function () {
      updateSetting(SIDE_PANEL_SETTINGS.outline, settingsShowOutline.checked);
    });
    settingsShowInspector.addEventListener("change", function () {
      updateSetting(SIDE_PANEL_SETTINGS.inspector, settingsShowInspector.checked);
    });
    settingsShowStatus.addEventListener("change", function () {
      updateSetting("showStatus", settingsShowStatus.checked);
    });
    settingsTypewriter.addEventListener("change", function () {
      updateSetting("typewriter", settingsTypewriter.checked);
    });
    settingsSourceLineNumbers.addEventListener("change", function () {
      updateSetting("sourceLineNumbers", settingsSourceLineNumbers.checked);
    });
    settingsCodeLineNumbers.addEventListener("change", function () {
      updateSetting("codeLineNumbers", settingsCodeLineNumbers.checked);
    });
    settingsIndentSize.addEventListener("change", function () {
      updateSetting("indentSize", Number(settingsIndentSize.value));
    });
    settingsListMarker.addEventListener("change", function () {
      updateSetting("unorderedMarker", settingsListMarker.value);
    });
    settingsAutoPairBrackets.addEventListener("change", function () {
      updateSetting("autoPairBrackets", settingsAutoPairBrackets.checked);
    });
    settingsAutoPairMarkdown.addEventListener("change", function () {
      updateSetting("autoPairMarkdown", settingsAutoPairMarkdown.checked);
    });
    settingsAlignIndent.addEventListener("change", function () {
      updateSetting("alignIndent", settingsAlignIndent.checked);
    });
    settingsEmoji.addEventListener("change", function () {
      updateSetting("emoji", settingsEmoji.checked);
    });
    settingsCopyMarkdown.addEventListener("change", function () {
      updateSetting("copyMarkdown", settingsCopyMarkdown.checked);
    });
    settingsCopyLine.addEventListener("change", function () {
      updateSetting("copyLine", settingsCopyLine.checked);
    });
    settingsSpellLang.addEventListener("change", function () {
      updateSetting("spellLang", settingsSpellLang.value);
    });
    settingsLaunch.addEventListener("change", function () {
      updateSetting("launch", settingsLaunch.value);
    });
    settingsOutlineCollapse.addEventListener("change", function () {
      updateSetting("outlineCollapse", settingsOutlineCollapse.checked);
    });
    settingsDefaultExt.addEventListener("change", function () {
      updateSetting("defaultExt", settingsDefaultExt.value);
    });
    settingsAutosaveSwitch.addEventListener("change", function () {
      updateSetting("autosaveSwitch", settingsAutosaveSwitch.checked);
    });
    settingsRecordHistory.addEventListener("change", function () {
      updateSetting("recordHistory", settingsRecordHistory.checked);
    });
    settingsDropMd.addEventListener("change", function () {
      updateSetting("dropMd", settingsDropMd.value);
    });
    settingsDropImport.addEventListener("change", function () {
      updateSetting("dropImport", settingsDropImport.value);
    });
    settingsImgLocal.addEventListener("change", function () {
      updateSetting("imgLocal", settingsImgLocal.checked);
    });
    settingsImgNetwork.addEventListener("change", function () {
      updateSetting("imgNetwork", settingsImgNetwork.checked);
    });
    settingsImgDotSlash.addEventListener("change", function () {
      updateSetting("imgDotSlash", settingsImgDotSlash.checked);
    });
    settingsImgEscape.addEventListener("change", function () {
      updateSetting("imgEscape", settingsImgEscape.checked);
    });
    settingsStrict.addEventListener("change", function () {
      updateSetting("strict", settingsStrict.checked);
    });
    settingsHeadingStyle.addEventListener("change", function () {
      updateSetting("headingStyle", settingsHeadingStyle.value);
    });
    settingsAutolink.addEventListener("change", function () {
      updateSetting("autolink", settingsAutolink.checked);
      updateAll();
    });
    settingsDiagrams.addEventListener("change", function () {
      updateSetting("diagrams", settingsDiagrams.checked);
      updateAll();
    });
    settingsGfmAlerts.addEventListener("change", function () {
      updateSetting("gfmAlerts", settingsGfmAlerts.checked);
      updateAll();
    });
    settingsSmartyMode.addEventListener("change", function () {
      updateSetting("smartyMode", settingsSmartyMode.value);
    });
    settingsSmartQuotes.addEventListener("change", function () {
      updateSetting("smartQuotes", settingsSmartQuotes.checked);
      updateSettingsControls();
    });
    settingsQuoteSingle.addEventListener("change", function () {
      updateSetting("quoteSingle", settingsQuoteSingle.value);
    });
    settingsQuoteDouble.addEventListener("change", function () {
      updateSetting("quoteDouble", settingsQuoteDouble.value);
    });
    settingsSmartDashes.addEventListener("change", function () {
      updateSetting("smartDashes", settingsSmartDashes.checked);
    });
    settingsUnicodePunct.addEventListener("change", function () {
      updateSetting("unicodePunct", settingsUnicodePunct.checked);
      updateAll();
    });
    settingsCodeWrap.addEventListener("change", function () {
      updateSetting("codeWrap", settingsCodeWrap.checked);
      updateAll();
    });
    settingsCodeShiftIndent.addEventListener("change", function () {
      updateSetting("codeShiftIndent", settingsCodeShiftIndent.checked);
    });
    settingsCodeIndent.addEventListener("change", function () {
      updateSetting("codeIndent", Number(settingsCodeIndent.value));
    });
    settingsDefaultCodeLang.addEventListener("change", function () {
      updateSetting("defaultCodeLang", settingsDefaultCodeLang.value);
    });
    settingsAutoLangWhen.addEventListener("change", function () {
      updateSetting("autoLangWhen", settingsAutoLangWhen.value);
    });
    settingsMathInline.addEventListener("change", function () {
      updateSetting("syntaxInlineMath", settingsMathInline.checked);
      settingsInlineMath.checked = settingsMathInline.checked;
      updateAll();
    });
    settingsLatexDelims.addEventListener("change", function () {
      updateSetting("latexDelims", settingsLatexDelims.checked);
      updateAll();
    });
    settingsCodeBlockMath.addEventListener("change", function () {
      updateSetting("codeBlockMath", settingsCodeBlockMath.checked);
      updateAll();
    });
    settingsPhysicsPkg.addEventListener("change", function () {
      updateSetting("physicsPkg", settingsPhysicsPkg.checked);
      invalidateKatexRenderCache();
      updateAll();
    });
    settingsMathNumbering.addEventListener("change", function () {
      updateSetting("mathNumbering", settingsMathNumbering.value);
      updateAll();
    });
    enableMathBtn.addEventListener("click", function () {
      updateSetting("syntaxInlineMath", true);
      updateSetting("codeBlockMath", true);
      updateSettingsControls();
      updateAll();
      setSaveStatus("mathEnabledStatus");
    });
    settingsSpaces.addEventListener("change", function () {
      updateSetting("spaces", settingsSpaces.value);
      updateAll();
    });
    settingsShowBr.addEventListener("change", function () {
      updateSetting("showBr", settingsShowBr.checked);
      updateAll();
    });
    settingsBreakExport.addEventListener("change", function () {
      updateSetting("breakExport", settingsBreakExport.value);
    });
    settingsExportDirMode.addEventListener("change", function () {
      updateSetting("exportDirMode", settingsExportDirMode.value);
    });
    settingsExportReveal.addEventListener("change", function () {
      updateSetting("exportReveal", settingsExportReveal.checked);
    });
    settingsFontAuto.addEventListener("click", function () {
      if (state.settings) state.settings.fontAuto = true;
      updateSetting("fontSize", 17);
    });
    settingsFontCustom.addEventListener("click", function () {
      updateSetting("fontAuto", false);
      updateSettingsControls();
    });
    settingsZoom.addEventListener("change", function () {
      updateSetting("zoom", Number(settingsZoom.value));
    });
    zoomResetBtn.addEventListener("click", function () {
      updateSetting("zoom", 100);
    });
    settingsCtrlWheelZoom.addEventListener("change", function () {
      updateSetting("ctrlWheelZoom", settingsCtrlWheelZoom.checked);
    });
    settingsReadingWpm.addEventListener("change", function () {
      updateSetting("readingWpm", Number(settingsReadingWpm.value));
      updateAll();
    });
    wpmResetBtn.addEventListener("click", function () {
      updateSetting("readingWpm", 382);
    });
    settingsShowToolbar.addEventListener("change", function () {
      updateSetting("showToolbar", settingsShowToolbar.checked);
    });
    settingsDarkThemeToggle.addEventListener("change", function () {
      updateSetting("darkThemeToggle", settingsDarkThemeToggle.checked);
      updateSettingsControls();
      applyShellState();
      invalidateDiagramRenders();
      renderDiagramsInPreview();
    });
    settingsDarkTheme.addEventListener("change", function () {
      updateSetting("darkTheme", settingsDarkTheme.value);
      applyShellState();
      invalidateDiagramRenders();
      renderDiagramsInPreview();
    });
    if (settingsAccentMode) {
      settingsAccentMode.addEventListener("change", function () {
        updateSetting("accentMode", settingsAccentMode.value);
        scheduleNativeShellSync();
      });
    }
    settingsDebug.addEventListener("change", function () {
      updateSetting("debugMode", settingsDebug.checked);
    });
    settingsShowBlockSource.addEventListener("change", function () {
      var enabled = settingsShowBlockSource.checked;
      updateSetting("showBlockSource", enabled);
      if (!enabled && state.sourceBlock) {
        transitionSourceView(null);
      }
    });
    if (prefsSearch) {
      prefsSearch.addEventListener("input", applyPrefsSearch);
    }
    customShortcutsBtn.addEventListener("click", openShortcuts);
    if (shortcutsResetBtn) {
      shortcutsResetBtn.addEventListener("click", function () {
        shortcutCaptureId = null;
        resetShortcutBindings();
        renderShortcutsList();
        if (shortcutsResetBtn.disabled) document.getElementById("shortcutsCloseBtn").focus();
      });
    }
    draftResetBtn.addEventListener("click", function () {
      confirmDialog(uiDialogText("resetDraftPrompt"), uiDialogText("reset"), uiDialogText("titleResetDraft")).then(function (ok) {
        if (!ok) return;
        try {
          localStorage.removeItem(STORAGE_KEY);
          setSaveStatus("draftResetStatus");
        } catch (error) {
          setSaveStatus("draftResetFailedStatus");
        }
      });
    });
    recentClearPrefsBtn.addEventListener("click", clearRecentDocuments);
    if (editorToolbar) {
      editorToolbar.addEventListener("mousedown", function (event) {
        event.preventDefault();
      });
      editorToolbar.addEventListener("click", function (event) {
        var button = event.target && event.target.closest ? event.target.closest("button[data-cmd]") : null;
        if (!button) return;
        dispatchCommand(button.getAttribute("data-cmd"));
      });
    }
    settingsFirstLineIndent.addEventListener("change", function () {
      updateSetting("firstLineIndent", settingsFirstLineIndent.checked);
    });
    settingsImageRefs.addEventListener("change", function () {
      updateSetting("imageRefs", settingsImageRefs.checked);
    });
    settingsAlwaysWordCount.addEventListener("change", function () {
      updateSetting("alwaysWordCount", settingsAlwaysWordCount.checked);
    });
    settingsHighlight.addEventListener("change", function () {
      updateSetting("syntaxHighlight", settingsHighlight.checked);
      updateAll();
    });
    settingsInlineMath.addEventListener("change", function () {
      updateSetting("syntaxInlineMath", settingsInlineMath.checked);
      updateAll();
    });
    settingsOrderedMarker.addEventListener("change", function () {
      updateSetting("orderedMarker", settingsOrderedMarker.value);
    });
    settingsLf.addEventListener("click", function () {
      updateSetting("crlf", false);
    });
    settingsCrlf.addEventListener("click", function () {
      updateSetting("crlf", true);
    });
    settingsSyntaxSup.addEventListener("change", function () {
      updateSetting("syntaxSuperscript", settingsSyntaxSup.checked);
      updateAll();
    });
    settingsSyntaxSub.addEventListener("change", function () {
      updateSetting("syntaxSubscript", settingsSyntaxSub.checked);
      updateAll();
    });
    settingsThemeLight.addEventListener("click", function () { setTheme("github"); });
    settingsThemeDark.addEventListener("click", function () { setTheme("night"); });
    settingsThemeNewsprint.addEventListener("click", function () { setTheme("newsprint"); });
    settingsThemePixyll.addEventListener("click", function () { setTheme("pixyll"); });
    if (settingsUiTypora) settingsUiTypora.addEventListener("click", function () { setUiStyle("typora"); });
    if (settingsUiObsidian) settingsUiObsidian.addEventListener("click", function () { setUiStyle("obsidian"); });
    if (settingsUiLang) settingsUiLang.addEventListener("change", function () { updateSetting("uiLang", settingsUiLang.value); });
    settingsAutosave.addEventListener("change", function () {
      updateSetting("autosave", settingsAutosave.checked);
    });
    document.querySelectorAll(".prefs-nav-item").forEach(function (navItem) {
      navItem.addEventListener("click", function () {
        var target = navItem.getAttribute("data-prefs");
        document.querySelectorAll(".prefs-nav-item").forEach(function (other) {
          other.classList.toggle("active", other === navItem);
        });
        document.querySelectorAll(".prefs-page").forEach(function (page) {
          page.classList.toggle("hidden", page.getAttribute("data-prefs-page") !== target);
        });
        if (prefsSearch) {
          prefsSearch.value = "";
          applyPrefsSearch();
        }
      });
    });
    input.addEventListener("scroll", function () {
      if (lineGutter) lineGutter.scrollTop = input.scrollTop;
    });
    input.addEventListener("input", updateLineGutter);
    document.getElementById("settingsCloseBtn").addEventListener("click", closeSettings);
    document.getElementById("shortcutsCloseBtn").addEventListener("click", closeShortcuts);
    shortcutsModal.addEventListener("click", function (event) {
      if (event.target === shortcutsModal) closeShortcuts();
    });
    settingsModal.addEventListener("click", function (event) {
      if (event.target === settingsModal) closeSettings();
    });
    document.getElementById("aboutCloseBtn").addEventListener("click", closeAbout);
    document.getElementById("commandCloseBtn").addEventListener("click", closeCommandPalette);
    document.getElementById("userGuideCloseBtn").addEventListener("click", closeUserGuide);
    document.getElementById("aboutGuideBtn").addEventListener("click", openUserGuide);
    document.getElementById("aboutLicensesBtn").addEventListener("click", openLicenses);
    document.getElementById("aboutCopyBtn").addEventListener("click", copyVersionInfo);
    document.getElementById("licensesCloseBtn").addEventListener("click", function () { hideManagedModal(document.getElementById("licensesModal")); });
    document.getElementById("licensesModal").addEventListener("click", function (event) {
      if (event.target === this) hideManagedModal(this);
      var link = event.target.closest && event.target.closest("a[href]");
      if (link && this.contains(link)) { event.preventDefault(); openExternalLink(link.getAttribute("href")); }
    });
    document.getElementById("licenseList").addEventListener("click", function (event) {
      var button = event.target.closest && event.target.closest("[data-license-id]");
      if (button) selectLicense(button.getAttribute("data-license-id"));
    });
    document.getElementById("licenseDocument").addEventListener("change", showLicenseDocument);
    document.getElementById("aboutSupportBtn").addEventListener("click", exportSupportReport);
    document.getElementById("aboutContactBtn").addEventListener("click", function () { if (releaseInfo.supportUrl) openExternalLink(releaseInfo.supportUrl); });
    document.getElementById("inspectorSummaryBtn").addEventListener("click", openRecentPanel);
    document.getElementById("aboutDiagnosticsBtn").addEventListener("click", function () {
      var expanded = this.getAttribute("aria-expanded") === "true";
      this.setAttribute("aria-expanded", expanded ? "false" : "true");
      document.getElementById("aboutDiagnostics").classList.toggle("hidden", expanded);
    });
    document.getElementById("userGuideModal").addEventListener("click", function (event) {
      if (event.target === this) closeUserGuide();
    });
    aboutModal.addEventListener("click", function (event) {
      if (event.target === aboutModal) closeAbout();
    });

    searchInput.addEventListener("input", updateSearch);
    searchInput.addEventListener("keydown", handleAppShortcut);
    searchInput.addEventListener("keydown", handleSearchKeydown);
    searchCaseToggle.addEventListener("change", function () { updateSearch(false); });
    searchWholeWordToggle.addEventListener("change", function () { updateSearch(false); });
    searchRegexToggle.addEventListener("change", function () { updateSearch(false); });
    replaceInput.addEventListener("keydown", handleAppShortcut);
    replaceInput.addEventListener("keydown", handleReplaceKeydown);
    document.getElementById("prevMatchBtn").addEventListener("click", function () { jumpMatch(-1); });
    document.getElementById("nextMatchBtn").addEventListener("click", function () { jumpMatch(1); });
    document.getElementById("replaceBtn").addEventListener("click", replaceActiveMatch);
    document.getElementById("replaceAllBtn").addEventListener("click", replaceAllMatches);

    commandSearch.addEventListener("input", renderCommandList);
    commandSearch.addEventListener("keydown", handleCommandKeydown);
    commandPalette.addEventListener("click", function (event) {
      if (event.target === commandPalette) closeCommandPalette();
    });
    document.addEventListener("keydown", handleGlobalKeydown);
    document.addEventListener("keydown", handleModalKeydown, true);
    document.addEventListener("focusin", constrainModalFocus);
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("languagechange", refreshPreferredLanguages);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) refreshPreferredLanguages();
    });
    if (saveState && typeof MutationObserver === "function") {
      new MutationObserver(function () {
        scheduleNativeShellSync();
      }).observe(saveState, { childList: true, characterData: true, subtree: true });
    }
  }

  function handleGlobalKeydown(event) {
    if (dialogResolve) {
      if (event.key === "Escape") {
        event.preventDefault();
        finishDialog(dialogCancelValue);
      } else if (event.key === "Enter" && event.target.tagName !== "BUTTON" && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        finishDialog(dialogPrimaryValue);
      }
      return;
    }
    if (nativeEditorBlocked()) return;
    if (nativeShell.enabled && !event.defaultPrevented && event.key === "F10" && !event.shiftKey) {
      event.preventDefault();
      captureNativeShellSelection();
      callNativeBridge("focusNativeMenu").catch(function () {});
      return;
    }
    if (!event.defaultPrevented && openMenuName && /^(ArrowDown|ArrowUp|ArrowLeft|ArrowRight|Home|End)$/.test(event.key)) {
      event.preventDefault();
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        var menuNames = MENUBAR_DEFINITIONS.map(function (def) { return def.name; });
        var currentMenuIndex = menuNames.indexOf(openMenuName);
        if (currentMenuIndex !== -1) {
          var nextMenuIndex = (currentMenuIndex + (event.key === "ArrowRight" ? 1 : -1) + menuNames.length) % menuNames.length;
          openMenuBarMenu(menuNames[nextMenuIndex]);
          focusMenuBarItem(menuNames[nextMenuIndex], 0);
        }
        return;
      }
      var targetIdx = event.key === "Home" ? 0 : (event.key === "End" ? -1 : null);
      if (targetIdx !== null) {
        focusMenuBarItem(openMenuName, targetIdx);
        return;
      }
      var menu = menubarRoot && menubarRoot.querySelector('[data-menu="' + openMenuName + '"]');
      if (!menu) return;
      var items = visibleMenuItems(menu);
      if (!items.length) return;
      var active = document.activeElement;
      var index = items.indexOf(active);
      var next = event.key === "ArrowDown" ? index + 1 : index - 1;
      if (next < 0) next = items.length - 1;
      if (next >= items.length) next = 0;
      items[next].focus();
      return;
    }
    if (!event.defaultPrevented && event.key === "Escape") {
      if (openMenuName) {
        event.preventDefault();
        var activeMenuButton = menubarRoot && menubarRoot.querySelector('[data-menu="' + openMenuName + '"] .menu-btn');
        closeMenuBarMenus();
        if (activeMenuButton && typeof activeMenuButton.focus === "function") activeMenuButton.focus();
        return;
      }
      if (contextMenuEl && !contextMenuEl.classList.contains("hidden")) {
        event.preventDefault();
        hideContextMenu();
        return;
      }
      if (state.focus) {
        event.preventDefault();
        toggleFocus();
        return;
      }
    }
    if (!event.defaultPrevented && handleAppShortcut(event)) return;
    if (!event.defaultPrevented && handleBlockOperationShortcut(event)) return;
    if (!event.defaultPrevented && handleEditorFormattingShortcut(event)) return;
    if (!event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.altKey && event.key === "F3") {
      event.preventDefault();
      if (searchInput.value) {
        jumpMatch(event.shiftKey ? -1 : 1);
      } else {
        focusSearch();
      }
      return;
    }
    if (event.key === "Escape") {
      closeCommandPalette();
      closeSettings();
      closeAbout();
      closeMenusExcept();
      hideVisualInlineToolbar();
      hideVisualBlockToolbar();
      hideVisualTableToolbar();
      hideVisualWikiPopover();
      hideVisualKbdPopover();
      hideVisualReferencePopover();
      hideVisualFrontmatterPopover();
      hideVisualFootnotePopover();
      hideVisualCalloutPopover();
      hideVisualImagePopover();
      hideVisualCodeToolbar();
      hideVisualMathPopover();
      hideVisualDiagramPopover();
    }
  }

  function handleEditorFormattingShortcut(event) {
    var target = event.target;
    var inSource = target === input;
    var inPreview = target === preview || (target && preview.contains(target));
    if (!inSource && !inPreview) return false;
    var mod = event.ctrlKey || event.metaKey;
    if (!mod || event.altKey) return false;
    var key = String(event.key || "").toLowerCase();
    if (!event.shiftKey && key === "b") {
      event.preventDefault();
      dispatchCommand("bold");
      return true;
    }
    if (!event.shiftKey && key === "i") {
      event.preventDefault();
      dispatchCommand("italic");
      return true;
    }
    if (event.shiftKey && key === "x") {
      event.preventDefault();
      dispatchCommand("strike");
      return true;
    }
    if (event.shiftKey && key === "h") {
      event.preventDefault();
      dispatchCommand("mark");
      return true;
    }
    if (!event.shiftKey && key === "e") {
      event.preventDefault();
      dispatchCommand("code");
      return true;
    }
    if (!event.shiftKey && key === "l") {
      event.preventDefault();
      dispatchCommand("link");
      return true;
    }
    if (!event.shiftKey && isShortcutKey(event, "/", "?")) {
      event.preventDefault();
      dispatchCommand("comment");
      return true;
    }
    if (!event.shiftKey && event.key === "0") {
      event.preventDefault();
      dispatchCommand("paragraph");
      return true;
    }
    if (!event.shiftKey && event.key === "1") {
      event.preventDefault();
      dispatchCommand("h1");
      return true;
    }
    if (!event.shiftKey && event.key === "2") {
      event.preventDefault();
      dispatchCommand("h2");
      return true;
    }
    if (!event.shiftKey && event.key === "3") {
      event.preventDefault();
      dispatchCommand("h3");
      return true;
    }
    if (!event.shiftKey && event.key === "4") {
      event.preventDefault();
      dispatchCommand("h4");
      return true;
    }
    if (!event.shiftKey && event.key === "5") {
      event.preventDefault();
      dispatchCommand("h5");
      return true;
    }
    if (!event.shiftKey && event.key === "6") {
      event.preventDefault();
      dispatchCommand("h6");
      return true;
    }
    if (event.shiftKey && key === "q") {
      event.preventDefault();
      dispatchCommand("quote");
      return true;
    }
    if (event.shiftKey && isShortcutKey(event, "7", "&")) {
      event.preventDefault();
      dispatchCommand("ordered");
      return true;
    }
    if (event.shiftKey && isShortcutKey(event, "8", "*")) {
      event.preventDefault();
      dispatchCommand("bullet");
      return true;
    }
    if (event.shiftKey && isShortcutKey(event, "9", "(")) {
      event.preventDefault();
      dispatchCommand("task");
      return true;
    }
    return false;
  }

  function handleBlockOperationShortcut(event) {
    var target = event.target;
    var inSource = target === input;
    var inPreview = target === preview || (target && preview.contains(target));
    if (!inSource && !inPreview) return false;
    var mod = event.ctrlKey || event.metaKey;
    var key = String(event.key || "").toLowerCase();
    if (event.altKey && !mod && !event.shiftKey && (event.key === "ArrowUp" || event.key === "Up")) {
      event.preventDefault();
      dispatchCommand("moveUp");
      return true;
    }
    if (event.altKey && !mod && !event.shiftKey && (event.key === "ArrowDown" || event.key === "Down")) {
      event.preventDefault();
      dispatchCommand("moveDown");
      return true;
    }
    if (mod && event.shiftKey && !event.altKey && key === "d") {
      event.preventDefault();
      dispatchCommand("duplicate");
      return true;
    }
    if (mod && event.shiftKey && !event.altKey && event.key === "Backspace") {
      event.preventDefault();
      dispatchCommand("deleteBlock");
      return true;
    }
    return false;
  }

  function changeFontSize(delta) {
    if (state.settings) state.settings.fontAuto = false;
    var current = state.settings ? state.settings.fontSize : 17;
    updateSetting("fontSize", clampNumber(current + delta, 14, 22, 17));
  }

  function resetFontSize() {
    if (state.settings) state.settings.fontAuto = true;
    updateSetting("fontSize", 17);
  }

  function handleAppShortcut(event) {
    var mod = event.ctrlKey || event.metaKey;
    var key = String(event.key || "").toLowerCase();
    if (!mod && !event.altKey && key === "f1") {
      event.preventDefault();
      openUserGuide();
      return true;
    }
    if (key === "f11") {
      event.preventDefault();
      toggleFullScreen();
      return true;
    }
    if (!mod || event.altKey) return false;
    if (!event.shiftKey && key === "u") {
      event.preventDefault();
      dispatchCommand("underline");
      return true;
    }
    if (event.shiftKey && key === "v") {
      event.preventDefault();
      pasteAsPlainText();
      return true;
    }
    if (!event.shiftKey && key === "n") {
      event.preventDefault();
      createNewDocument();
      return true;
    }
    if (!event.shiftKey && key === "o") {
      event.preventDefault();
      handleImportClick();
      return true;
    }
    if (key === "s") {
      event.preventDefault();
      commandById(event.shiftKey ? "saveDocumentAs" : "saveDocument").run();
      return true;
    }
    if (!event.shiftKey && key === "p") {
      event.preventDefault();
      printDocument();
      return true;
    }
    if (!event.shiftKey && key === "k") {
      event.preventDefault();
      openCommandPalette();
      return true;
    }
    if (!event.shiftKey && key === "f") {
      event.preventDefault();
      focusSearch();
      return true;
    }
    if (!event.shiftKey && key === "h") {
      event.preventDefault();
      focusReplace();
      return true;
    }
    if (!event.shiftKey && key === "g") {
      event.preventDefault();
      promptGoToLine();
      return true;
    }
    if (!event.shiftKey && event.key === ",") {
      event.preventDefault();
      openSettings();
      return true;
    }
    if (event.shiftKey && key === "f") {
      event.preventDefault();
      toggleFocus();
      return true;
    }
    if (event.shiftKey && key === "t") {
      event.preventDefault();
      toggleTheme();
      return true;
    }
    if (!event.shiftKey && (key === "=" || key === "+")) {
      event.preventDefault();
      changeFontSize(1);
      return true;
    }
    if (!event.shiftKey && key === "-") {
      event.preventDefault();
      changeFontSize(-1);
      return true;
    }
    if (event.shiftKey && isShortcutKey(event, "/", "?")) {
      event.preventDefault();
      openShortcuts();
      return true;
    }
    if (!event.shiftKey && isShortcutKey(event, "/")) {
      var target = event.target;
      var inEditor = target === input || target === preview || (target && preview.contains(target));
      if (!inEditor) {
        event.preventDefault();
        openShortcuts();
        return true;
      }
    }
    return false;
  }

  function cancelSourceRefresh() {
    window.clearTimeout(sourceRefreshTimer);
    sourceRefreshTimer = null;
    sourceRefreshStarted = 0;
  }

  function flushSourceRefresh() {
    if (sourceRefreshTimer !== null) updateAll();
  }

  function refreshSourceInput() {
    if (state.mode !== "source") {
      updateAll();
      return;
    }
    // Text, history and dirty state belong to the input transaction. Parsing
    // and the hidden preview/panels are derived work and can share one refresh
    // across a typing burst. Bound the delay during continuous typing.
    if (sourceRefreshTimer === null) sourceRefreshStarted = Date.now();
    window.clearTimeout(sourceRefreshTimer);
    var remaining = SOURCE_REFRESH_MAX_DELAY - (Date.now() - sourceRefreshStarted);
    sourceRefreshTimer = window.setTimeout(function () { updateAll(); }, Math.max(0, Math.min(SOURCE_REFRESH_DELAY, remaining)));
    updateCursor();
  }

  function updateAll(options) {
    cancelSourceRefresh();
    options = options || {};
    state.lastParse = options.parsed || parseMarkdown(input.value);
    if (!options.preservePreview) {
      hideVisualBlockToolbar();
      hideVisualTableToolbar();
      hideVisualWikiPopover();
      hideVisualKbdPopover();
      hideVisualReferencePopover();
      hideVisualFrontmatterPopover();
      hideVisualFootnotePopover();
      hideVisualCalloutPopover();
      hideVisualImagePopover();
      hideVisualCodeToolbar();
      hideVisualMathPopover();
      hideVisualDiagramPopover();
      hideVisualInlineToolbar();
      state.rendering = true;
      state.mathEquationCount = 0;
      setPreviewHtml(state.lastParse.html);
      state.rendering = false;
      syncPreviewEditable();
    } else {
      ensureTrailingParagraph();
    }
    renderDocumentPanels(state.lastParse);
    renderMathInPreview();
    renderDiagramsInPreview();
    highlightCodeBlocksInPreview();
    updateStats();
    updateCursor();
    updateSearch(false);
    updateHistoryControls();
  }

  function markdownSnapshot(reason) {
    return {
      markdown: input.value,
      title: docTitle.value,
      selectionStart: input.selectionStart || 0,
      selectionEnd: input.selectionEnd || input.selectionStart || 0,
      sourceDirection: input.selectionDirection || "none",
      visualSelection: state.mode === "write" ? window.EditorCore.selection.capture(preview) : null,
      reason: reason || "edit",
    };
  }

  function pushHistory(reason, force) {
    if (state.restoringHistory) return;
    var snapshot = markdownSnapshot(reason);
    var current = state.history[state.historyIndex];
    state.historyPending = false;
    if (!force && current && current.markdown === snapshot.markdown && current.title === snapshot.title) {
      updateHistoryControls();
      return;
    }
    if (state.historyIndex < state.history.length - 1) {
      state.history = state.history.slice(0, state.historyIndex + 1);
    }
    state.history.push(snapshot);
    if (state.history.length > HISTORY_LIMIT) state.history.shift();
    state.historyIndex = state.history.length - 1;
    updateHistoryControls();
  }

  function queueHistory(reason) {
    if (state.restoringHistory) return;
    state.historyPending = true;
    updateHistoryControls();
    window.clearTimeout(state.historyTimer);
    state.historyTimer = window.setTimeout(function () {
      flushEditorInput();
      pushHistory(reason);
    }, 320);
  }

  function flushHistory(reason) {
    window.clearTimeout(state.historyTimer);
    pushHistory(reason);
  }

  function restoreHistory(snapshot) {
    if (!snapshot) return;
    state.restoringHistory = true;
    input.value = snapshot.markdown;
    docTitle.value = snapshot.title || docTitle.value;
    applyShellState();
    updateAll();
    var start = Math.min(snapshot.selectionStart || 0, input.value.length);
    var end = Math.min(snapshot.selectionEnd == null ? start : snapshot.selectionEnd, input.value.length);
    input.setSelectionRange(start, end, snapshot.sourceDirection || "none");
    if (state.mode === "write" && snapshot.visualSelection) {
      window.EditorCore.selection.restore(preview, snapshot.visualSelection, true);
      holdRenderedInlineAtSelection();
    }
    updateCursor();
    state.historyPending = false;
    updateHistoryControls();
    scheduleSave();
    state.restoringHistory = false;
  }

  function undoHistory() {
    flushEditorInput();
    flushHistory("undo-boundary");
    if (state.historyIndex <= 0) {
      updateHistoryControls();
      return;
    }
    state.historyIndex -= 1;
    restoreHistory(state.history[state.historyIndex]);
  }

  function redoHistory() {
    flushEditorInput();
    flushHistory("redo-boundary");
    if (state.historyIndex >= state.history.length - 1) {
      updateHistoryControls();
      return;
    }
    state.historyIndex += 1;
    restoreHistory(state.history[state.historyIndex]);
  }

  function updateHistoryControls() {
    var canUndo = state.historyIndex > 0 || state.historyPending;
    var canRedo = state.historyIndex >= 0 && state.historyIndex < state.history.length - 1;
    document.querySelectorAll("[data-command=\"undo\"]").forEach(function (button) {
      button.disabled = !canUndo;
      button.setAttribute("aria-disabled", canUndo ? "false" : "true");
    });
    document.querySelectorAll("[data-command=\"redo\"]").forEach(function (button) {
      button.disabled = !canRedo;
      button.setAttribute("aria-disabled", canRedo ? "false" : "true");
    });
    scheduleNativeShellSync();
  }

  function effectiveTheme() {
    if (state.settings && state.settings.darkThemeToggle && state.osDark) {
      return (state.settings && state.settings.darkTheme) || "night";
    }
    return state.theme;
  }

  function applyShellState() {
    var theme = effectiveTheme();
    app.setAttribute("data-theme", theme);
    app.setAttribute("data-ui", state.uiStyle === "obsidian" ? "obsidian" : "typora");
    var rootAttrs = document.documentElement;
    rootAttrs.setAttribute("data-theme", theme);
    rootAttrs.setAttribute("data-ui", state.uiStyle === "obsidian" ? "obsidian" : "typora");
    app.setAttribute("data-mode", state.mode);
    app.setAttribute("data-focus", state.focus ? "on" : "off");
    app.setAttribute("data-dirty", state.dirty ? "true" : "false");
    app.setAttribute("data-status", state.settings && state.settings.showStatus ? "on" : "off");
    app.setAttribute("data-typewriter", state.settings && state.settings.typewriter ? "on" : "off");
    if (focusBtn) {
      focusBtn.classList.toggle("active", Boolean(state.focus));
      focusBtn.setAttribute("aria-pressed", state.focus ? "true" : "false");
    }
    if (themeBtn) {
      var darkActive = theme === "night";
      themeBtn.classList.toggle("active", darkActive);
      themeBtn.setAttribute("aria-pressed", darkActive ? "true" : "false");
      var themeIcon = themeBtn.querySelector(".mdl2");
      if (themeIcon) themeIcon.textContent = darkActive ? "\uE706" : "\uE708";
    }
    if (state.settings) {
      app.style.setProperty("--editor-font-size", state.settings.fontSize + "px");
      app.style.setProperty("--source-font-size", Math.max(12, state.settings.fontSize - 2) + "px");
      app.style.setProperty("--editor-line-width", state.settings.lineWidth + "px");
      applyInlineContentMetrics();
      input.spellcheck = Boolean(state.settings.spellcheck);
      preview.setAttribute("spellcheck", state.settings.spellcheck ? "true" : "false");
      applyDocumentLanguage();
      var zoom = clampNumber(state.settings.zoom, 50, 300, 100);
      document.body.style.zoom = String(zoom / 100);
      handleHostResize();
      preview.classList.toggle("preserve-spaces", state.settings.spaces !== "collapse");
      preview.classList.toggle("code-wrap", state.settings.codeWrap === true);
      preview.classList.toggle("hide-math-eq-no", state.settings.mathNumbering === "none");
    }
    if (editorToolbar) {
      editorToolbar.classList.toggle("hidden", !(state.settings && state.settings.showToolbar));
    }
    syncLegacyWebTheme();
    syncNativeTitleBarTheme();
    document.querySelectorAll("button[data-mode]").forEach(function (button) {
      button.classList.toggle("active", button.getAttribute("data-mode") === state.mode);
      if (button.classList.contains("segmented")) button.setAttribute("aria-pressed", String(button.getAttribute("data-mode") === state.mode));
    });
    refreshMenuBarChecks();
    syncPreviewEditable();
    updateLineGutter();
  }

  function refreshPreferredLanguages() {
    applyDocumentLanguage();
    if (document.documentElement.lang === getUiLanguage()) return;
    applyUiLanguage();
    if (nativePreferences) callNativeBridge("refreshNativePreferences").catch(function () {});
    if (nativeShortcuts) callNativeBridge("refreshNativeShortcuts").catch(function () {});
  }

  function applyDocumentLanguage() {
    var language = getDocumentLanguage();
    if (input.getAttribute("lang") !== language) input.setAttribute("lang", language);
    if (preview.getAttribute("lang") !== language) preview.setAttribute("lang", language);
  }

  function getDocumentLanguage() {
    var selected = state.settings && state.settings.spellLang;
    if (selected && selected !== "auto") return selected;
    var languages = window.navigator.languages;
    return (languages && languages[0]) || window.navigator.language || document.documentElement.lang || "und";
  }

  // EdgeHTML resolves var()-based font sizes and max-widths to invalid values
  // (the line-width cap computes to "none", so the rendered document runs
  // edge to edge). Inline styles are engine-proof and mirror the same values
  // the stylesheet expresses through custom properties, including the per-skin
  // line-width caps (typora 860px, obsidian 700px).
  function updateLineGutter() {
    if (!lineGutter) return;
    var visible = state.mode === "source" && state.settings && state.settings.sourceLineNumbers;
    lineGutter.classList.toggle("hidden", !visible);
    if (!visible) return;
    var lines = input.value.split("\n").length;
    if (lines !== lineGutterCount) {
      var html = "";
      for (var i = 1; i <= lines; i += 1) html += i + "<br>";
      lineGutter.innerHTML = html;
      lineGutterCount = lines;
    }
    lineGutter.scrollTop = input.scrollTop;
  }

  function applyInlineContentMetrics() {
    var fontSize = state.settings.fontSize;
    var lineWidth = state.settings.lineWidth;
    var skinCap = state.uiStyle === "obsidian" ? 700 : 860;
    preview.style.fontSize = fontSize + "px";
    preview.style.width = "auto";
    preview.style.maxWidth = Math.min(lineWidth, skinCap) + "px";
    preview.classList.toggle("hide-code-line-no", !(state.settings && state.settings.codeLineNumbers));
    preview.classList.toggle("first-line-indent", Boolean(state.settings && state.settings.firstLineIndent));
    var cc = document.getElementById("charCount");
    var rt = document.getElementById("readTime");
    var statsOn = !(state.settings && state.settings.alwaysWordCount === false);
    if (cc) cc.classList.toggle("hidden", !statsOn);
    if (rt) rt.classList.toggle("hidden", !statsOn);
    input.style.fontSize = Math.max(12, fontSize - 2) + "px";
    input.style.tabSize = String(state.settings.indentSize || 2);
    preview.style.tabSize = String(state.settings.codeIndent);
  }

  // EdgeHTML can keep a stale layout viewport after the host window moves or
  // resizes (viewport units and auto margins then resolve against the old
  // size). Pinning the shell to the reported inner size on every resize event
  // forces the layout back in sync.
  function handleHostResize() {
    var scale = clampNumber(state.settings && state.settings.zoom, 50, 300, 100) / 100;
    var width = innerWidth / scale;
    app.style.width = width + "px";
    app.style.height = (innerHeight / scale) + "px";
    document.documentElement.setAttribute("data-compact", String(width <= 700));
    // SplitView changes the WebView width. Use the outer window to avoid a dock/overlay resize loop.
    var workspaceWidth = nativeShell.workspaceEnabled && hostWindowWidth ? hostWindowWidth / scale : width;
    document.documentElement.setAttribute("data-narrow", String(workspaceWidth <= 820));
    state.singleSidePanel = workspaceWidth <= 1120;
    applySidePanelVisibility();
    positionMenuBarPanel();
    queueTypewriterScroll();
  }

  function setHostInteractionMode(mode, continuum, inputPaneOpen, windowWidth, animations) {
    hostWindowWidth = Number(windowWidth) || 0;
    var interaction = mode === "touch" ? "touch" : "mouse";
    var isTouch = interaction === "touch";
    var isContinuum = continuum === "true";
    var isSipOpen = inputPaneOpen === "true";
    var root = document.documentElement;
    root.setAttribute("data-interaction", interaction);
    root.setAttribute("data-touch", String(isTouch));
    root.setAttribute("data-continuum", String(isContinuum));
    root.setAttribute("data-input-pane", String(isSipOpen));
    root.setAttribute("data-reduced-motion", String(animations === "false"));
    if (hostResizeFrame !== null) {
      if (useResizeFrame) window.cancelAnimationFrame(hostResizeFrame);
      else window.clearTimeout(hostResizeFrame);
    }
    flushHostResize();
    return JSON.stringify({
      interaction: interaction,
      touch: isTouch,
      continuum: isContinuum,
      inputPane: isSipOpen,
      compact: root.getAttribute("data-compact") === "true",
      narrow: root.getAttribute("data-narrow") === "true"
    });
  }

  var hostResizeFrame = null;
  var useResizeFrame = typeof window.requestAnimationFrame === "function" && typeof window.cancelAnimationFrame === "function";
  function flushHostResize() {
    hostResizeFrame = null;
    handleHostResize();
    updateLineGutter();
  }
  window.addEventListener("resize", function () {
    if (hostResizeFrame !== null) return;
    hostResizeFrame = useResizeFrame ? window.requestAnimationFrame(flushHostResize) : window.setTimeout(flushHostResize, 16);
  });

  // EdgeHTML (the Windows 10 UWP WebView engine) collapses the whole document
  // layout to zero-height boxes when a large innerHTML replacement happens on
  // an element that is contenteditable at the time. Swapping the markup while
  // editing is temporarily disabled keeps the layout alive; small in-place
  // edits (append, execCommand) stay on the contenteditable path.
  function withPreviewEditingSuspended(callback) {
    var wasEditable = preview.getAttribute("contenteditable") === "true";
    if (wasEditable) preview.setAttribute("contenteditable", "false");
    try {
      callback();
    } finally {
      if (wasEditable) preview.setAttribute("contenteditable", "true");
    }
  }

  function setPreviewHtml(html) {
    visualInputPending = false;
    visualCompositionHtml = null;
    withPreviewEditingSuspended(function () {
      preview.innerHTML = html;
    });
    visualSourceProjection = createVisualSourceProjection();
    if (state.sourceBlock && !preview.contains(state.sourceBlock)) {
      state.sourceBlock = null;
      state.sourceBlockRange = null;
    }
    if (state.sourceInline && !preview.contains(state.sourceInline)) {
      state.sourceInline = null;
      state.sourceInlineMeta = null;
    }
    if (state.sourceInlineCooldown && !preview.contains(state.sourceInlineCooldown.el)) {
      state.sourceInlineCooldown = null;
    }
    hydrateDocumentImages().catch(function (error) { setSaveStatus("localImagesUnavailable", error.message); });
  }

  // KaTeX's stylesheet is cached at startup so self-contained HTML exports can
  // embed the rendered formulas with their styles; best-effort, silently
  // skipped when the asset is unavailable.
  function cacheExportKatexCss() {
    try {
      var request = new XMLHttpRequest();
      request.open("GET", "./vendor/katex/katex.min.css", true);
      request.onreadystatechange = function () {
        if (request.readyState === 4 && request.status === 200) {
          exportKatexCssText = String(request.responseText || "");
        }
      };
      request.send(null);
    } catch (error) { /* exports fall back to raw math sources */ }
  }

  // Renders math through the bundled KaTeX assets when they are available.
  // The parser's own source elements stay in the DOM (hidden by CSS) so every
  // serializer and popover keeps reading the original text; the rendered
  // output is appended as inert, non-editable siblings.
  // Rendered-output cache: preview regeneration rebuilds the math nodes on
  // every keystroke, so identical formulas reuse the previous KaTeX markup
  // instead of re-rendering.
  function katexRenderCached(source, target, displayMode) {
    var cacheKey = (displayMode ? "d:" : "i:") + source;
    var cached = katexRenderCache[cacheKey];
    if (cached !== undefined) {
      target.innerHTML = cached;
      return true;
    }
    try {
      window.katex.render(source, target, { displayMode: displayMode, throwOnError: false, output: "html", macros: getKatexMacroExtensions() });
    } catch (error) {
      return false;
    }
    if (Object.keys(katexRenderCache).length > 300) katexRenderCache = {};
    katexRenderCache[cacheKey] = target.innerHTML;
    return true;
  }

  // ---- Syntax highlighting for fenced code (vendored highlight.js v9) ----
  var hljsLoader = null;

  function ensureHljsReady(done) {
    if (window.hljs) {
      done();
      return;
    }
    if (!hljsLoader) {
      hljsLoader = new Promise(function (resolve, reject) {
        var script = document.createElement("script");
        script.src = "./vendor/highlight/highlight.min.js?v=" + window.EditorCodeLanguages.bundleSha256;
        script.onload = function () { resolve(); };
        script.onerror = function () { reject(new Error("highlight.js load failed")); };
        document.head.appendChild(script);
      });
    }
    hljsLoader.then(function () {
      ensureHljsReady(done);
    }).catch(function () { /* highlighting stays unavailable */ });
  }

  window.__mdDebugHljs = function () {
    return { aliases: typeof window.EditorCodeLanguages.aliases, keys: Object.keys(window.EditorCodeLanguages.aliases).length, loader: typeof hljsLoader };
  };

  function hljsLanguageFor(rawInfo) {
    var name = window.EditorCore.code.language(rawInfo);
    return /^(text|txt|plaintext)$/.test(name) ? "" : name;
  }

  function codeFenceInfoOf(pre) {
    return decodeDataAttr(pre.getAttribute("data-md-code-info-source") || "") ||
      decodeDataAttr(pre.getAttribute("data-md-code-info") || "") ||
      pre.getAttribute("data-lang") || "";
  }



  function highlightCodeBlocksInPreview() {
    if (visualEditorCore && visualEditorCore.isComposing()) return;
    var blocks = preview.querySelectorAll("pre[data-lang]:not([data-hl-state])");
    if (!blocks.length) return;
    var needsLoad = false;
    Array.prototype.forEach.call(blocks, function (pre) {
      if (!hljsLanguageFor(codeFenceInfoOf(pre))) pre.setAttribute("data-hl-state", "unsupported");
      else if (!window.hljs) needsLoad = true;
    });
    if (needsLoad) { ensureHljsReady(highlightCodeBlocksInPreview); return; }
    Array.prototype.forEach.call(blocks, function (pre) {
      if (pre.hasAttribute("data-hl-state")) return;
      var language = hljsLanguageFor(codeFenceInfoOf(pre));
      var supported = window.hljs && window.hljs.getLanguage(language);
      var rendered = supported && window.EditorCore.code.highlight(preview, pre, language, function (source) {
        return window.hljs.highlight(language, source, true).value;
      });
      pre.setAttribute("data-hl-state", rendered ? "done" : "unsupported");
    });
  }

  function renderMathInPreview() {
    if (!window.katex) return;
    Array.prototype.forEach.call(preview.querySelectorAll("section.md-math"), function (section) {
      var code = section.querySelector("pre > code");
      if (!code) return;
      var source = code.textContent;
      if (section.getAttribute("data-katex-src") === source && section.querySelector(".math-render")) return;
      section.setAttribute("data-katex-src", source);
      section.setAttribute("data-katex", "1");
      var target = document.createElement("div");
      target.className = "math-render";
      target.setAttribute("contenteditable", "false");
      target.setAttribute("tabindex", "0");
      section.appendChild(target);
      section.classList.add("math-rendered");
      if (katexRenderCached(source, target, true)) {
        code.parentElement.style.display = "none";
        if (state.settings && state.settings.mathNumbering === "doc") {
          state.mathEquationCount = (state.mathEquationCount || 0) + 1;
          var eqNo = document.createElement("span");
          eqNo.className = "eq-no";
          eqNo.setAttribute("contenteditable", "false");
          eqNo.textContent = "(" + state.mathEquationCount + ")";
          section.appendChild(eqNo);
        }
      } else {
        target.remove();
        section.classList.remove("math-rendered");
      }
    });
    Array.prototype.forEach.call(preview.querySelectorAll("code.inline-math"), function (node) {
      var source = node.getAttribute("data-md-inline-math") || node.textContent || "";
      if (node.getAttribute("data-katex-src") === source && node.querySelector(".katex")) return;
      node.setAttribute("data-katex-src", source);
      node.setAttribute("data-katex", "1");
      var formula = source.replace(/^\$+/, "").replace(/\$+$/, "").replace(/^\\\(/, "").replace(/\\\)$/, "").trim();
      var target = document.createElement("span");
      target.setAttribute("contenteditable", "false");
      if (!katexRenderCached(formula, target, false)) return;
      node.textContent = "";
      node.appendChild(target);
      node.classList.add("inline-math-rendered");
    });
  }

  // Diagrams render through lazily-loaded bundled mermaid (v8, UMD). The raw
  // source pre stays in the DOM hidden for serializers and the diagram
  // popover; renders are keyed to the source so preserved-preview updates
  // only re-render changed diagrams, and failures leave the source visible.
  var mermaidLoader = null;
  var mermaidThemeRendered = "";

  function ensureMermaidReady(done) {
    if (window.mermaid) {
      var activeTheme = effectiveTheme();
      if (mermaidThemeRendered !== activeTheme) {
        mermaidThemeRendered = activeTheme;
        try {
          window.mermaid.initialize({ startOnLoad: false, theme: activeTheme === "night" ? "dark" : "neutral" });
        } catch (error) { /* keep defaults */ }
      }
      done();
      return;
    }
    if (!mermaidLoader) {
      mermaidLoader = new Promise(function (resolve, reject) {
        var script = document.createElement("script");
        script.src = "./vendor/mermaid/mermaid.min.js";
        script.onload = function () { resolve(); };
        script.onerror = function () { reject(new Error("mermaid load failed")); };
        document.head.appendChild(script);
      });
    }
    mermaidLoader.then(function () {
      ensureMermaidReady(done);
    }).catch(function () { /* rendering stays unavailable */ });
  }

  function renderDiagramsInPreview() {
    Array.prototype.forEach.call(preview.querySelectorAll("section.md-diagram"), function (section) {
      var code = section.querySelector("pre > code");
      if (!code) return;
      var source = code.textContent;
      if (section.getAttribute("data-mermaid-src") === source && section.querySelector(".diagram-render svg")) return;
      section.setAttribute("data-mermaid-src", source);
      section.setAttribute("data-mermaid", "1");
      var target = section.querySelector(".diagram-render");
      if (!target) {
        target = document.createElement("div");
        target.className = "diagram-render";
        target.setAttribute("contenteditable", "false");
        section.appendChild(target);
        section.classList.add("diagram-rendered");
      }
      var renderVersion = (diagramRenderVersions.get(section) || 0) + 1;
      diagramRenderVersions.set(section, renderVersion);
      var documentId = visualEditorCore ? visualEditorCore.snapshot().documentId : null;
      function currentRender() {
        return preview.contains(section) && target.parentNode === section &&
          diagramRenderVersions.get(section) === renderVersion && code.textContent === source &&
          section.getAttribute("data-mermaid-src") === source &&
          (!visualEditorCore || visualEditorCore.snapshot().documentId === documentId);
      }
      ensureMermaidReady(function () {
        if (!window.mermaid || !currentRender()) return;
        var renderId = "mmd-" + Date.now() + "-" + Math.floor(Math.random() * 1000000);
        var parseFailed = null;
        window.mermaid.parseError = function (error) { parseFailed = error; };
        try {
          window.mermaid.render(renderId, source, function (svg) {
            if (!currentRender()) return;
            if (parseFailed) {
              section.setAttribute("data-mermaid-error", String(parseFailed && parseFailed.message || parseFailed || "render failed").slice(0, 200));
              return;
            }
            if (!svg) return;
            target.innerHTML = svg;
            section.classList.add("diagram-rendered");
          });
          var leftover = document.getElementById("d" + renderId);
          if (leftover && leftover.parentElement === document.body) leftover.remove();
          if (parseFailed) {
            section.setAttribute("data-mermaid-error", String(parseFailed && parseFailed.message || parseFailed || "render failed").slice(0, 200));
          }
        } catch (error) {
          section.setAttribute("data-mermaid-error", String(error && error.message || error || "render threw").slice(0, 200));
        }
      });
    });
  }

  function syncPreviewEditable() {
    var editable = state.mode === "write";
    preview.setAttribute("contenteditable", editable ? "true" : "false");
    preview.setAttribute("aria-label", editable ? "Visual Markdown editor" : "Rendered preview");
    preview.classList.toggle("is-editable", editable);
    preview.querySelectorAll(".task-check").forEach(function (checkbox) {
      checkbox.disabled = !editable;
    });
    if (!editable) {
      hideVisualBlockToolbar();
      hideVisualTableToolbar();
      hideContextMenu();
      hideVisualWikiPopover();
      hideVisualKbdPopover();
      hideVisualReferencePopover();
      hideVisualFrontmatterPopover();
      hideVisualFootnotePopover();
      hideVisualCalloutPopover();
      hideVisualImagePopover();
      hideVisualCodeToolbar();
      hideVisualMathPopover();
      hideVisualDiagramPopover();
    }
    ensureTrailingParagraph();
  }

  function ensureTrailingParagraph() {
    preview.classList.toggle("is-empty", !input.value.trim());
    window.EditorCore.ensureTrailingParagraph(preview, {
      editable: state.mode === "write",
      placeholder: input.value.trim() ? "" : "Start writing"
    });
  }

  function storageDiagnostic(status, detail) {
    return {
      status: status || "ready",
      detail: detail || "Autosave ready",
    };
  }

  function attachStorageDiagnostic(record, diagnostic) {
    var value = record && typeof record === "object" && !Array.isArray(record) ? record : {};
    value.__storageDiagnostic = diagnostic;
    return value;
  }

  function parseStoredWorkspace(raw) {
    if (!raw) {
      return attachStorageDiagnostic({}, storageDiagnostic("empty", "No local autosave found"));
    }
    try {
      var parsed = JSON.parse(String(raw));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return attachStorageDiagnostic({}, storageDiagnostic("recovered", "Autosave was invalid; loaded welcome document"));
      }
      return attachStorageDiagnostic(parsed, storageDiagnostic("loaded", "Autosave loaded"));
    } catch (error) {
      return attachStorageDiagnostic({}, storageDiagnostic("recovered", "Autosave was unreadable; loaded welcome document"));
    }
  }

  function sharedPreferences() {
    return { theme: state.theme, uiStyle: state.uiStyle, mode: state.mode, focus: state.focus,
      settings: state.settings, settingsVersion: 2 };
  }

  function refreshWindowRecents() {
    if (!multiWindow) return;
    try {
      var raw = localStorage.getItem(RECENTS_KEY);
      if (!raw || raw === lastRecents) return;
      state.recentDocuments = normalizeRecentDocuments(JSON.parse(raw));
      lastRecents = JSON.stringify(state.recentDocuments);
      renderRecentDocuments();
    } catch (error) { /* Keep the current list if storage is unavailable. */ }
  }

  function saveWindowPreferences() {
    // Background autosaves must not publish stale settings or recent files.
    var preferences = JSON.stringify(sharedPreferences());
    var recent = JSON.stringify(state.recentDocuments);
    if (lastPreferences !== preferences || !localStorage.getItem(PREFERENCES_KEY)) {
      localStorage.setItem(PREFERENCES_KEY, preferences);
      lastPreferences = preferences;
    }
    if (lastRecents !== recent || !localStorage.getItem(RECENTS_KEY)) {
      localStorage.setItem(RECENTS_KEY, recent);
      lastRecents = recent;
    }
  }

  function openDocumentWindow(payload) {
    return callNativeBridge("newDocumentWindow", payload).then(function () { return true; })
      .catch(function (error) { setSaveStatus("importFailed", error.message); return false; });
  }

  function recoverDocumentWindows() {
    if (!multiWindow || windowMatch || recoveryStarted) return;
    recoveryStarted = true;
    var pending = Promise.resolve();
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (key.indexOf(DRAFT_PREFIX) !== 0) continue;
        var id = key.slice(DRAFT_PREFIX.length);
        if (/^[0-9a-f]{32}$/.test(id)) pending = pending.then(openDocumentWindow.bind(null, { draftId: id }));
      }
    } catch (error) { setSaveStatus("storageUnavailable"); }
  }

  function loadStored() {
    try {
      var stored = parseStoredWorkspace(localStorage.getItem(STORAGE_KEY) || "");
      if (!multiWindow) return stored;
      var preferences = localStorage.getItem(PREFERENCES_KEY);
      var recent = localStorage.getItem(RECENTS_KEY);
      var original = windowMatch && (!preferences || !recent)
        ? parseStoredWorkspace(localStorage.getItem(WORKSPACE_KEY) || "") : stored;
      var shared = preferences ? parseStoredWorkspace(preferences) : original;
      ["theme", "uiStyle", "mode", "focus", "settings", "settingsVersion"].forEach(function (key) {
        stored[key] = shared[key];
      });
      stored.recentDocuments = original.recentDocuments;
      if (recent) {
        try {
          var items = JSON.parse(recent);
          if (Array.isArray(items)) stored.recentDocuments = items;
        } catch (error) { /* Keep the workspace list. */ }
      }
      if (windowMatch && !Object.prototype.hasOwnProperty.call(stored, "markdown")) {
        stored.markdown = "";
        stored.title = "Untitled";
      }
      return stored;
    } catch (error) {
      return attachStorageDiagnostic({}, storageDiagnostic("unavailable", "Autosave storage unavailable"));
    }
  }

  function inspectAutosave(raw) {
    var stored = parseStoredWorkspace(raw);
    return stored.__storageDiagnostic;
  }

  function isLegacyDefaultDocument(markdown, title) {
    return title.length === LEGACY_DEFAULT_TITLE_LENGTH &&
      stableStringHash(title) === LEGACY_DEFAULT_TITLE_HASH &&
      markdown.length === LEGACY_DEFAULT_MARKDOWN_LENGTH &&
      stableStringHash(markdown) === LEGACY_DEFAULT_MARKDOWN_HASH;
  }

  function stableStringHash(text) {
    var value = 0;
    for (var index = 0; index < text.length; index += 1) {
      value = ((value << 5) - value + text.charCodeAt(index)) | 0;
    }
    return String(value);
  }

  function normalizeShortcutMap(map) {
    var out = {};
    if (!map || typeof map !== "object" || Array.isArray(map)) return out;
    Object.keys(map).forEach(function (id) {
      if (map[id] === "") {
        out[id] = "";
        return;
      }
      var accel = String(map[id] || "").trim();
      if (accel && /^[A-Za-z]$|^F([1-9]|1[0-2])$|^Enter$|^Space$|^(?:(?:Ctrl|Alt|Shift|Meta)\+)+(?:[A-Za-z0-9]|F(?:[1-9]|1[0-2])|Enter|Space)$/.test(accel)) {
        out[id] = accel;
      }
    });
    return out;
  }

  function accelFromEvent(event) {
    var key = shortcutEventKey(event).toUpperCase();
    if (key === "SPACE") key = "Space";
    var parts = [];
    if (event.ctrlKey) parts.push("Ctrl");
    if (event.altKey) parts.push("Alt");
    if (event.shiftKey) parts.push("Shift");
    if (event.metaKey) parts.push("Meta");
    parts.push(key);
    var accel = parts.join("+");
    return isCapturedShortcut(accel) ? accel : "";
  }

  function isCapturedShortcut(accel) {
    return accel === accel.trim() && /^(?=.+\+)(?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?(?:Meta\+)?(?:[A-Z0-9]|F(?:[1-9]|1[0-2])|Space)$/.test(accel);
  }

  function shortcutEventKey(event) {
    var key = String(event.key || "");
    if (key === " " || key === "Spacebar") return "Space";
    if (key === "ArrowUp") return "Up";
    if (key === "ArrowDown") return "Down";
    if (isShortcutKey(event, "/", "?")) return "/";
    if (/^Digit[0-9]$/.test(event.code || "")) return event.code.slice(5);
    var virtualKey = event.keyCode || event.which;
    if (!event.code && virtualKey >= 48 && virtualKey <= 57) return String.fromCharCode(virtualKey);
    return key;
  }

  function accelMatches(event, accel) {
    if (!accel) return false;
    var need = { ctrl: false, alt: false, shift: false, meta: false };
    var segs = String(accel).split("+");
    var key = segs.pop();
    segs.forEach(function (seg) {
      var s = seg.toLowerCase();
      if (s === "ctrl") need.ctrl = true;
      else if (s === "alt") need.alt = true;
      else if (s === "shift") need.shift = true;
      else if (s === "meta") need.meta = true;
    });
    if (need.ctrl !== (event.ctrlKey || false)) return false;
    if (need.alt !== (event.altKey || false)) return false;
    if (need.shift !== (event.shiftKey || false)) return false;
    if (need.meta !== (event.metaKey || false)) return false;
    return shortcutEventKey(event).toLowerCase() === key.toLowerCase();
  }

  function overriddenDefaultMatches(event, command) {
    var binding = command.shortcut;
    if (accelMatches(event, binding)) return true;
    if (event.metaKey && !event.ctrlKey && binding.indexOf("Ctrl+") === 0 &&
        accelMatches(event, binding.replace("Ctrl+", "Meta+"))) return true;
    if (command.id === "redo") return accelMatches(event, "Ctrl+Shift+Z") || accelMatches(event, "Shift+Meta+Z");
    if (command.id === "fontLarger" && event.key === "+") return event.ctrlKey || event.metaKey;
    if (command.id === "shortcuts" && (accelMatches(event, "Ctrl+/") || accelMatches(event, "Meta+/"))) {
      return event.target !== input && event.target !== preview && !preview.contains(event.target);
    }
    return false;
  }

  function handleShortcutOverride(event) {
    var custom = state.settings && state.settings.shortcuts;
    if (!custom || event.defaultPrevented || nativeEditorBlocked() || event.isComposing || event.keyCode === 229) return;
    var editorCore = event.target === input ? sourceEditorCore : (preview.contains(event.target) ? visualEditorCore : null);
    if (editorCore && editorCore.isComposing(event)) return;
    var overridden = Object.keys(custom).map(commandById).filter(Boolean);
    var match = overridden.find(function (command) { return accelMatches(event, custom[command.id]); });
    if (!match && !overridden.some(function (command) { return overriddenDefaultMatches(event, command); })) return;
    event.preventDefault();
    event.stopPropagation();
    if (match && !(state.mode === "read" && READ_MODE_BLOCKED_COMMANDS[match.id])) match.run();
  }

  var shortcutCaptureId = null;

  function beginShortcutCapture(commandId) {
    shortcutCaptureId = commandId;
    renderShortcutsList();
    focusShortcutRow(commandId);
  }

  function cancelShortcutCapture() {
    var commandId = shortcutCaptureId;
    shortcutCaptureId = null;
    renderShortcutsList();
    focusShortcutRow(commandId);
  }

  function focusShortcutRow(commandId) {
    var row = shortcutsList.querySelector('[data-shortcut-id="' + commandId + '"]');
    if (row) row.focus();
  }

  function handleShortcutCaptureKeydown(event) {
    if (shortcutCaptureId === null) return;
    if (event.key === "Escape") {
      event.preventDefault();
      cancelShortcutCapture();
      return;
    }
    var accel = accelFromEvent(event);
    if (!accel) return;
    event.preventDefault();
    event.stopPropagation();
    var targetId = shortcutCaptureId;
    shortcutCaptureId = null;
    setShortcutBinding(commandById(targetId), accel);
    renderShortcutsList();
    focusShortcutRow(targetId);
  }

  function setShortcutBinding(target, accel) {
    var current = state.settings && state.settings.shortcuts || {};
    var next = {};
    Object.keys(current).forEach(function (id) { next[id] = current[id]; });
    if (accel) {
      var owners = Object.create(null);
      commands.forEach(function (command) {
        var effective = commandShortcutText(command).toLowerCase();
        if (!effective || command === target) return;
        if (!owners[effective]) owners[effective] = [];
        owners[effective].push(command);
      });
      var binding = accel.toLowerCase();
      (owners[binding] || []).forEach(function (command) {
        var defaultBinding = command.shortcut.toLowerCase();
        if (defaultBinding !== binding && (!defaultBinding || !owners[defaultBinding])) delete next[command.id];
        else next[command.id] = "";
      });
    }
    if (target.shortcut.toLowerCase() === accel.toLowerCase()) delete next[target.id];
    else next[target.id] = accel;
    updateSetting("shortcuts", next);
  }

  function resetShortcutBindings() {
    updateSetting("shortcuts", {});
  }

  function autolinkEnabled() {
    return !(state.settings && state.settings.autolink === false);
  }

  function diagramsEnabled() {
    return !!(state.settings && state.settings.diagrams !== false);
  }

  function getKatexMacroExtensions() {
    if (!(state.settings && state.settings.physicsPkg)) return undefined;
    return {
      "\\grad": "\\nabla",
      "\\div": "\\nabla\\cdot",
      "\\curl": "\\nabla\\times",
      "\\laplacian": "\\nabla^2",
      "\\abs": "\\left|#1\\right|",
      "\\norm": "\\left\\|#1\\right\\|",
      "\\order": "\\mathcal{O}\\left(#1\\right)",
    };
  }

  function invalidateKatexRenderCache() {
    katexRenderCache = {};
  }

  function quoteCharsFor(kind) {
    var style = kind === "single"
      ? (state.settings && state.settings.quoteSingle)
      : (state.settings && state.settings.quoteDouble);
    if (style === "straight") return kind === "single" ? ["'", "'"] : ['"', '"'];
    return kind === "single" ? ["\u2018", "\u2019"] : ["\u201C", "\u201D"];
  }

  function convertSmartPunct(text) {
    var value = String(text || "");
    value = value.replace(/---/g, "\u2014").replace(/--/g, "\u2013");
    value = value.replace(/"([^"]*)"/g, function (_, body) {
      var pair = quoteCharsFor("double");
      return pair[0] + body + pair[1];
    });
    value = value.replace(/'([^']*)'/g, function (_, body) {
      var pair = quoteCharsFor("single");
      return pair[0] + body + pair[1];
    });
    return value;
  }

  function maybeUnicodePunct(line) {
    if (!(state.settings && state.settings.unicodePunct)) return line;
    var text = String(line || "");
    if (text.indexOf("`") !== -1 || text.indexOf("$") !== -1) return text;
    return convertSmartPunct(text);
  }

  function blockConflictForStrict(kind) {
    var selected = input.value.slice(input.selectionStart, input.selectionEnd) ||
      input.value.split("\n")[currentSourceLineIndex()] || "";
    var lines = selected.split("\n");
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i] || "";
      if (kind === "quote" && /^\s*(?:[-+*]|\d+[.)])\s/.test(line)) return true;
      if (kind === "list" && /^>\s?/.test(line)) return true;
    }
    return false;
  }

  function currentSourceLineIndex() {
    var before = input.value.slice(0, input.selectionStart);
    return before.split("\n").length - 1;
  }

  function normalizeSettings(settings) {
    settings = settings || {};
    var legacyPanelsOpen = settings.showPanels === true;
    return {
      fontSize: clampNumber(settings.fontSize, 14, 22, 17),
      lineWidth: clampNumber(settings.lineWidth, 620, 980, 780),
      spellcheck: settings.spellcheck !== false,
      showOutline: typeof settings.showOutline === "boolean" ? settings.showOutline : legacyPanelsOpen,
      showInspector: typeof settings.showInspector === "boolean" ? settings.showInspector : legacyPanelsOpen,
      showStatus: settings.showStatus !== false,
      typewriter: settings.typewriter === true,
      syntaxSuperscript: settings.syntaxSuperscript === true,
      syntaxSubscript: settings.syntaxSubscript === true,
      syntaxHighlight: settings.syntaxHighlight !== false,
      syntaxInlineMath: settings.syntaxInlineMath !== false,
      orderedMarker: [".", ")"].indexOf(settings.orderedMarker) !== -1 ? settings.orderedMarker : ".",
      crlf: settings.crlf === true,
      sourceLineNumbers: settings.sourceLineNumbers === true,
      codeLineNumbers: settings.codeLineNumbers !== false,
      indentSize: clampNumber(settings.indentSize, 2, 8, 2),
      unorderedMarker: ["-", "*", "+"].indexOf(settings.unorderedMarker) !== -1 ? settings.unorderedMarker : "-",
      autoPair: settings.autoPair !== false,
      firstLineIndent: settings.firstLineIndent === true,
      imageRefs: settings.imageRefs === true,
      alwaysWordCount: settings.alwaysWordCount !== false,
      autosave: settings.autosave !== false,
      alignIndent: settings.alignIndent !== false,
      autoPairBrackets: settings.autoPairBrackets !== false && settings.autoPair !== false,
      autoPairMarkdown: settings.autoPairMarkdown !== false && settings.autoPair !== false,
      emoji: settings.emoji !== false,
      copyMarkdown: settings.copyMarkdown === true,
      copyLine: settings.copyLine === true,
      spellLang: /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(settings.spellLang || "") ? settings.spellLang : "auto",
      launch: ["new", "reopen"].indexOf(settings.launch) !== -1 ? settings.launch : "new",
      outlineCollapse: settings.outlineCollapse !== false,
      defaultExt: [".md", ".markdown", ".txt"].indexOf(settings.defaultExt) !== -1 ? settings.defaultExt : ".md",
      autosaveSwitch: settings.autosaveSwitch !== false,
      recordHistory: settings.recordHistory !== false,
      dropMd: ["open", "import"].indexOf(settings.dropMd) !== -1 ? settings.dropMd : "open",
      dropImport: ["open", "import"].indexOf(settings.dropImport) !== -1 ? settings.dropImport : "import",
      imgLocal: settings.imgLocal !== false,
      imgNetwork: settings.imgNetwork !== false,
      imgDotSlash: settings.imgDotSlash === true,
      imgEscape: settings.imgEscape !== false,
      strict: settings.strict === true,
      headingStyle: ["atx", "setext"].indexOf(settings.headingStyle) !== -1 ? settings.headingStyle : "atx",
      autolink: settings.autolink !== false,
      diagrams: settings.diagrams !== false,
      gfmAlerts: settings.gfmAlerts !== false,
      smartyMode: ["input", "paste", "off"].indexOf(settings.smartyMode) !== -1 ? settings.smartyMode : "input",
      smartQuotes: settings.smartQuotes === true,
      quoteSingle: ["curly", "straight"].indexOf(settings.quoteSingle) !== -1 ? settings.quoteSingle : "curly",
      quoteDouble: ["curly", "straight"].indexOf(settings.quoteDouble) !== -1 ? settings.quoteDouble : "curly",
      smartDashes: settings.smartDashes === true,
      unicodePunct: settings.unicodePunct === true,
      codeWrap: settings.codeWrap === true,
      codeShiftIndent: settings.codeShiftIndent !== false,
      codeIndent: clampNumber(settings.codeIndent, 2, 8, 4),
      defaultCodeLang: typeof settings.defaultCodeLang === "string" ? settings.defaultCodeLang.slice(0, 40) : "",
      autoLangWhen: ["md", "never"].indexOf(settings.autoLangWhen) !== -1 ? settings.autoLangWhen : "md",
      latexDelims: settings.latexDelims !== false,
      codeBlockMath: settings.codeBlockMath !== false,
      physicsPkg: settings.physicsPkg === true,
      mathNumbering: ["none", "doc"].indexOf(settings.mathNumbering) !== -1 ? settings.mathNumbering : "none",
      spaces: ["preserve", "collapse"].indexOf(settings.spaces) !== -1 ? settings.spaces : "preserve",
      showBr: settings.showBr !== false,
      breakExport: ["preserve", "collapse"].indexOf(settings.breakExport) !== -1 ? settings.breakExport : "preserve",
      exportDirMode: ["auto", "docs"].indexOf(settings.exportDirMode) !== -1 ? settings.exportDirMode : "auto",
      exportReveal: settings.exportReveal === true,
      fontAuto: settings.fontAuto !== false,
      zoom: clampNumber(settings.zoom, 50, 300, 100),
      ctrlWheelZoom: settings.ctrlWheelZoom !== false,
      readingWpm: clampNumber(settings.readingWpm, 60, 1200, 382),
      showToolbar: settings.showToolbar === true,
      darkThemeToggle: settings.darkThemeToggle === true,
      debugMode: settings.debugMode === true,
      showBlockSource: settings.showBlockSource !== false,
      shortcuts: normalizeShortcutMap(settings.shortcuts),
      uiLang: ["en", "zh-CN", "auto"].indexOf(settings.uiLang) !== -1 ? settings.uiLang : "en",
      darkTheme: ["night", "newsprint", "pixyll"].indexOf(settings.darkTheme) !== -1 ? settings.darkTheme : "night",
      accentMode: settings.accentMode === "system" ? "system" : "typelle",
    };
  }

  function clampNumber(value, min, max, fallback) {
    var number = Number(value);
    if (!isFinite(number)) return fallback;
    return Math.max(min, Math.min(max, number));
  }

  function sidePanelOpen(panel) {
    return Boolean(state.settings && state.settings[SIDE_PANEL_SETTINGS[panel]]);
  }

  function sidePanelVisible(panel) {
    return !state.focus && sidePanelOpen(panel) &&
      (!state.singleSidePanel || panel === state.activeSidePanel || !sidePanelOpen(state.activeSidePanel));
  }

  function applySidePanelVisibility() {
    var outlineVisible = sidePanelVisible("outline");
    var inspectorVisible = sidePanelVisible("inspector");
    app.setAttribute("data-outline", outlineVisible ? "on" : "off");
    app.setAttribute("data-inspector", inspectorVisible ? "on" : "off");
    var summary = inspectorVisible && nativeShell.inspectorSummaryEnabled && nativeInspectorView === "summary";
    app.setAttribute("data-inspector-summary", nativeShell.inspectorSummaryEnabled ? (summary ? "shown" : "delegated") : "off");
    var outline = document.getElementById("outlineSidebar");
    if (nativeShell.workspaceEnabled) outline.setAttribute("aria-hidden", "true");
    else outline.removeAttribute("aria-hidden");
    var inspector = document.getElementById("inspectorSidebar");
    if (summary || (inspectorVisible && nativeShell.workspaceEnabled)) inspector.setAttribute("aria-hidden", "true");
    else inspector.removeAttribute("aria-hidden");

    var drawerPanel = null;
    if (document.documentElement.getAttribute("data-narrow") === "true") {
      if (outlineVisible) drawerPanel = "outline";
      else if (inspectorVisible) drawerPanel = "inspector";
    }
    if (!drawerPanel) state.sidePanelDrawer = null;
    else if (!state.sidePanelDrawer || state.sidePanelDrawer.panel !== drawerPanel) {
      state.sidePanelDrawer = { panel: drawerPanel, backTarget: String(++webBackTargetSequence) };
    }
    var outlineButton = document.getElementById("ribbonFilesBtn");
    outlineButton.classList.toggle("active", outlineVisible);
    outlineButton.setAttribute("aria-pressed", String(outlineVisible));
    refreshSidePanelMenuChecks();
    scheduleNativeShellSync();
  }

  function setSidePanelOpen(panel, open) {
    var exitFocus = open && state.focus;
    if (open) state.activeSidePanel = panel;
    if (exitFocus) state.focus = false;
    if (open !== sidePanelOpen(panel)) {
      updateSetting(SIDE_PANEL_SETTINGS[panel], open);
    } else if (exitFocus) {
      applyShellState();
      scheduleSave();
    } else {
      applySidePanelVisibility();
    }
  }

  function toggleSidePanel(panel) {
    if (panel === "inspector" && !sidePanelVisible(panel)) nativeInspectorView = "summary";
    setSidePanelOpen(panel, !sidePanelVisible(panel));
  }

  function openRecentPanel() {
    nativeInspectorView = "summary";
    setSidePanelOpen("inspector", true);
    if (nativeShell.inspectorSummaryEnabled) callNativeBridge("focusNativeInspectorSummary").catch(function () {});
  }

  function updateSetting(key, value) {
    if (!state.settings) state.settings = normalizeSettings();
    state.settings[key] = value;
    state.settings = normalizeSettings(state.settings);
    applyShellState();
    if (key === "uiLang") {
      applyUiLanguage();
    } else if (key === "shortcuts") {
      buildMenuBar();
    }
    updateSettingsControls();
    saveNow();
  }

  function updateSettingsControls() {
    if (!state.settings) return;
    settingsFontSize.value = String(state.settings.fontSize);
    settingsFontSizeValue.textContent = state.settings.fontSize + " px";
    settingsLineWidth.value = String(state.settings.lineWidth);
    settingsLineWidthValue.textContent = state.settings.lineWidth + " px";
    settingsSpellcheck.checked = Boolean(state.settings.spellcheck);
    settingsShowOutline.checked = sidePanelOpen("outline");
    settingsShowInspector.checked = sidePanelOpen("inspector");
    settingsShowStatus.checked = Boolean(state.settings.showStatus);
    settingsTypewriter.checked = Boolean(state.settings.typewriter);
    settingsSourceLineNumbers.checked = Boolean(state.settings.sourceLineNumbers);
    settingsCodeLineNumbers.checked = Boolean(state.settings.codeLineNumbers);
    settingsIndentSize.value = String(state.settings.indentSize);
    settingsListMarker.value = state.settings.unorderedMarker;
    settingsAutoPairBrackets.checked = Boolean(state.settings.autoPairBrackets);
    settingsAutoPairMarkdown.checked = Boolean(state.settings.autoPairMarkdown);
    settingsAlignIndent.checked = Boolean(state.settings.alignIndent);
    settingsEmoji.checked = Boolean(state.settings.emoji);
    settingsCopyMarkdown.checked = Boolean(state.settings.copyMarkdown);
    settingsCopyLine.checked = Boolean(state.settings.copyLine);
    if (state.settings.spellLang !== "auto" && !Array.prototype.some.call(settingsSpellLang.options, function (option) { return option.value === state.settings.spellLang; })) {
      var languageOption = document.createElement("option");
      languageOption.value = state.settings.spellLang;
      languageOption.textContent = state.settings.spellLang;
      settingsSpellLang.appendChild(languageOption);
    }
    settingsSpellLang.value = state.settings.spellLang;
    settingsLaunch.value = state.settings.launch;
    settingsOutlineCollapse.checked = Boolean(state.settings.outlineCollapse);
    settingsDefaultExt.value = state.settings.defaultExt;
    settingsAutosaveSwitch.checked = Boolean(state.settings.autosaveSwitch);
    settingsRecordHistory.checked = Boolean(state.settings.recordHistory);
    settingsDropMd.value = state.settings.dropMd;
    settingsDropImport.value = state.settings.dropImport;
    settingsImgLocal.checked = Boolean(state.settings.imgLocal);
    settingsImgNetwork.checked = Boolean(state.settings.imgNetwork);
    settingsImgDotSlash.checked = Boolean(state.settings.imgDotSlash);
    settingsImgDotSlash.disabled = !state.settings.imageRefs;
    settingsImgEscape.checked = Boolean(state.settings.imgEscape);
    settingsStrict.checked = Boolean(state.settings.strict);
    settingsHeadingStyle.value = state.settings.headingStyle;
    settingsAutolink.checked = Boolean(state.settings.autolink);
    settingsDiagrams.checked = Boolean(state.settings.diagrams);
    settingsGfmAlerts.checked = Boolean(state.settings.gfmAlerts);
    settingsSmartyMode.value = state.settings.smartyMode;
    settingsSmartQuotes.checked = Boolean(state.settings.smartQuotes);
    settingsQuoteSingle.value = state.settings.quoteSingle;
    settingsQuoteDouble.value = state.settings.quoteDouble;
    settingsQuoteSingle.disabled = !state.settings.smartQuotes;
    settingsQuoteDouble.disabled = !state.settings.smartQuotes;
    settingsSmartDashes.checked = Boolean(state.settings.smartDashes);
    settingsUnicodePunct.checked = Boolean(state.settings.unicodePunct);
    settingsCodeWrap.checked = Boolean(state.settings.codeWrap);
    settingsCodeShiftIndent.checked = Boolean(state.settings.codeShiftIndent);
    settingsCodeIndent.value = String(state.settings.codeIndent);
    settingsDefaultCodeLang.value = state.settings.defaultCodeLang;
    settingsAutoLangWhen.value = state.settings.autoLangWhen;
    settingsMathInline.checked = Boolean(state.settings.syntaxInlineMath);
    settingsLatexDelims.checked = Boolean(state.settings.latexDelims);
    settingsCodeBlockMath.checked = Boolean(state.settings.codeBlockMath);
    settingsPhysicsPkg.checked = Boolean(state.settings.physicsPkg);
    settingsMathNumbering.value = state.settings.mathNumbering;
    settingsSpaces.value = state.settings.spaces;
    settingsShowBr.checked = Boolean(state.settings.showBr);
    settingsBreakExport.value = state.settings.breakExport;
    settingsExportDirMode.value = state.settings.exportDirMode;
    settingsExportReveal.checked = Boolean(state.settings.exportReveal);
    settingsFontAuto.classList.toggle("active", Boolean(state.settings.fontAuto));
    settingsFontCustom.classList.toggle("active", !state.settings.fontAuto);
    settingsFontAuto.setAttribute("aria-checked", state.settings.fontAuto ? "true" : "false");
    settingsFontCustom.setAttribute("aria-checked", state.settings.fontAuto ? "false" : "true");
    settingsFontSize.disabled = Boolean(state.settings.fontAuto);
    settingsZoom.value = String(state.settings.zoom);
    settingsCtrlWheelZoom.checked = Boolean(state.settings.ctrlWheelZoom);
    settingsReadingWpm.value = String(state.settings.readingWpm);
    settingsShowToolbar.checked = Boolean(state.settings.showToolbar);
    settingsDarkThemeToggle.checked = Boolean(state.settings.darkThemeToggle);
    settingsDarkTheme.value = state.settings.darkTheme;
    settingsDarkTheme.disabled = !state.settings.darkThemeToggle;
    if (settingsAccentMode) settingsAccentMode.value = state.settings.accentMode || "typelle";
    settingsDebug.checked = Boolean(state.settings.debugMode);
    settingsShowBlockSource.checked = Boolean(state.settings.showBlockSource !== false);
    settingsLf.classList.toggle("active", !state.settings.crlf);
    settingsCrlf.classList.toggle("active", Boolean(state.settings.crlf));
    settingsLf.setAttribute("aria-checked", state.settings.crlf ? "false" : "true");
    settingsCrlf.setAttribute("aria-checked", state.settings.crlf ? "true" : "false");
    settingsFirstLineIndent.checked = Boolean(state.settings.firstLineIndent);
    settingsImageRefs.checked = Boolean(state.settings.imageRefs);
    settingsAlwaysWordCount.checked = Boolean(state.settings.alwaysWordCount);
    settingsHighlight.checked = Boolean(state.settings.syntaxHighlight);
    settingsInlineMath.checked = Boolean(state.settings.syntaxInlineMath);
    settingsOrderedMarker.value = state.settings.orderedMarker;
    settingsCrlf.checked = Boolean(state.settings.crlf);
    settingsAutosave.checked = state.settings.autosave !== false;
    settingsSyntaxSup.checked = Boolean(state.settings.syntaxSuperscript);
    settingsSyntaxSub.checked = Boolean(state.settings.syntaxSubscript);
    settingsThemeLight.classList.toggle("active", state.theme === "github");
    settingsThemeDark.classList.toggle("active", state.theme === "night");
    settingsThemeNewsprint.classList.toggle("active", state.theme === "newsprint");
    settingsThemePixyll.classList.toggle("active", state.theme === "pixyll");
    if (settingsUiTypora) {
      settingsUiTypora.classList.toggle("active", state.uiStyle !== "obsidian");
      settingsUiTypora.setAttribute("aria-checked", state.uiStyle !== "obsidian" ? "true" : "false");
    }
    if (settingsUiObsidian) {
      settingsUiObsidian.classList.toggle("active", state.uiStyle === "obsidian");
      settingsUiObsidian.setAttribute("aria-checked", state.uiStyle === "obsidian" ? "true" : "false");
    }
    if (settingsUiLang) settingsUiLang.value = state.settings.uiLang || "en";
    updateLineGutter();
  }

  function prefsNodeSearchText(node) {
    var parts = [String(node.textContent || "")];
    var elements = [node];
    if (node.querySelectorAll) {
      var nested = node.querySelectorAll("[data-i18n], [data-i18n-title], [data-i18n-aria]");
      for (var n = 0; n < nested.length; n += 1) elements.push(nested[n]);
    }
    for (var i = 0; i < elements.length; i += 1) {
      var el = elements[i];
      if (!el || !el.getAttribute) continue;
      ["data-i18n", "data-i18n-title", "data-i18n-aria"].forEach(function (attr) {
        var key = el.getAttribute(attr);
        if (!key) return;
        if (UI_I18N_EN[key]) parts.push(UI_I18N_EN[key]);
        if (UI_I18N_ZH[key]) parts.push(UI_I18N_ZH[key]);
      });
    }
    return parts.join(" ").toLowerCase();
  }

  function preferenceRowAvailable(row) {
    return row !== settingsDebug.parentElement || !settingsDebug.disabled;
  }

  function applyPrefsSearch() {
    if (!prefsSearch) return;
    var query = String(prefsSearch.value || "").trim().toLowerCase();
    var pages = document.querySelectorAll(".prefs-page");
    if (query === "") {
      var activeBtn = document.querySelector(".prefs-nav-item.active");
      var activeTab = (activeBtn && activeBtn.getAttribute("data-prefs")) || "markdown";
      for (var p = 0; p < pages.length; p += 1) {
        var page = pages[p];
        page.classList.toggle("hidden", page.getAttribute("data-prefs-page") !== activeTab);
        var nodes = page.children;
        for (var c = 0; c < nodes.length; c += 1) {
          nodes[c].classList.remove("search-hide");
        }
      }
      if (prefsSearchEmpty) prefsSearchEmpty.classList.add("hidden");
      return;
    }
    var totalMatches = 0;
    for (var pi = 0; pi < pages.length; pi += 1) {
      var pg = pages[pi];
      var children = pg.children;
      var pageMatches = 0;
      var pendingHint = null;
      var pendingHintSelfMatch = false;
      var pendingSectionMatch = false;
      var flushHint = function () {
        if (!pendingHint) return;
        var showHint = pendingHintSelfMatch || pendingSectionMatch;
        pendingHint.classList.toggle("search-hide", !showHint);
      };
      for (var i = 0; i < children.length; i += 1) {
        var node = children[i];
        if (!preferenceRowAvailable(node)) continue;
        var matched = prefsNodeSearchText(node).indexOf(query) !== -1;
        if (node.classList && node.classList.contains("settings-hint")) {
          flushHint();
          pendingHint = node;
          pendingHintSelfMatch = matched;
          pendingSectionMatch = false;
          if (matched) pageMatches += 1;
          continue;
        }
        node.classList.toggle("search-hide", !matched);
        if (matched) {
          pageMatches += 1;
          pendingSectionMatch = true;
        }
      }
      flushHint();
      pg.classList.toggle("hidden", pageMatches === 0);
      totalMatches += pageMatches;
    }
    if (prefsSearchEmpty) prefsSearchEmpty.classList.toggle("hidden", totalMatches > 0);
  }

  function openSettings() {
    if (nativePreferences || nativeShortcuts || nativeProductInfo) return;
    updateSettingsControls();
    if (!nativeShell.preferencesEnabled || modalFrames.length) {
      openWebSettings();
      return;
    }
    var session = captureNativePanelFocus();
    session.companionVisible = false;
    nativePreferences = session;
    updateModalAccessibility();
    function fallback() {
      if (nativePreferences !== session) return;
      closeNativePreferences();
      openWebSettings();
    }
    callNativeBridge("showNativePreferences", buildNativePreferences()).then(function (result) {
      if (!result || result.shown !== true) fallback();
    }, fallback);
  }

  function openWebSettings() {
    showManagedModal(settingsModal, prefsSearch);
    if (prefsSearch) {
      prefsSearch.value = "";
      applyPrefsSearch();
      prefsSearch.focus();
    }
  }

  function closeSettings() {
    hideManagedModal(settingsModal);
  }

  function preferenceControlKind(control) {
    if (control.tagName === "BUTTON") return control.classList.contains("segmented") ? "choice" : "action";
    if (control.tagName === "SELECT") return "select";
    if (control.tagName !== "INPUT") return "";
    if (control.type === "checkbox") return "toggle";
    return /^(text|number|range)$/.test(control.type) ? control.type : "";
  }

  function describePreferenceControl(control, kind, row, label) {
    var model = { id: control.id, kind: kind, enabled: !control.disabled };
    model.label = control.getAttribute("aria-label") || (control.tagName === "BUTTON" ? control.textContent.trim() : label);
    if (kind === "toggle") model.value = String(control.checked);
    else if (kind === "choice") model.value = String(control.classList.contains("active"));
    else model.value = kind === "action" ? "" : control.value;
    if (kind === "select") {
      model.options = Array.prototype.filter.call(control.options, function (option) { return !option.disabled; }).map(function (option) {
        return { value: option.value, label: option.textContent.trim() };
      });
    }
    if (kind === "range") {
      model.minimum = Number(control.min);
      model.maximum = Number(control.max);
      model.step = Number(control.step);
      var output = row.querySelector("output");
      model.output = output ? output.textContent.trim() : "";
    }
    if (kind === "text") model.placeholder = control.getAttribute("placeholder") || "";
    if (kind === "number") {
      var suffix = control.nextElementSibling;
      model.suffix = suffix && suffix.tagName === "SPAN" ? suffix.textContent.trim() : "";
    }
    return model;
  }

  function buildNativePreferences() {
    var categoryList = settingsModal.querySelector(".prefs-sections");
    var categories = Array.prototype.map.call(categoryList.querySelectorAll("[data-prefs]"), function (nav) {
      var id = nav.getAttribute("data-prefs");
      var page = settingsModal.querySelector('[data-prefs-page="' + id + '"]');
      var rows = Array.prototype.filter.call(page.children, preferenceRowAvailable).map(function (node) {
        var label = node.firstElementChild && node.firstElementChild.tagName === "SPAN"
          ? node.firstElementChild.textContent.trim() : "";
        if (node.classList.contains("settings-check")) label = node.textContent.trim();
        var controls = [];
        Array.prototype.forEach.call(node.querySelectorAll("input[id], select[id], button[id]"), function (control) {
          var kind = preferenceControlKind(control);
          if (kind) controls.push(describePreferenceControl(control, kind, node, label));
        });
        if (!controls.length) {
          label = node.children.length ? Array.prototype.map.call(node.children, function (child) {
            return child.textContent.trim();
          }).join("\n") : node.textContent.trim();
        }
        return {
          kind: controls.length ? "controls" : "text",
          label: node.classList.contains("settings-check") ? "" : label,
          heading: node.getAttribute("role") === "heading",
          search: prefsNodeSearchText(node),
          controls: controls,
        };
      });
      return { id: id, label: nav.textContent.trim(), rows: rows };
    });
    var active = categoryList.querySelector(".active");
    return {
      version: 1,
      title: settingsModal.getAttribute("aria-label"),
      closeLabel: document.getElementById("settingsCloseBtn").textContent.trim(),
      searchLabel: prefsSearch.getAttribute("aria-label"),
      searchPlaceholder: prefsSearch.getAttribute("placeholder"),
      noResults: prefsSearchEmpty.textContent.trim(),
      categoryLabel: categoryList.getAttribute("aria-label"),
      activeCategory: active ? active.getAttribute("data-prefs") : categories[0].id,
      language: getUiLanguage(),
      toggleOnLabel: uiDialogText("toggleOn"),
      toggleOffLabel: uiDialogText("toggleOff"),
      dark: effectiveTheme() === "night",
      palette: readNativeThemePalette(),
      categories: categories,
    };
  }

  function changeNativePreference(id, value) {
    if (!nativePreferences || nativeShortcuts || modalFrames.length || nativeShell.dialogDepth) return "false";
    var control = document.getElementById(id);
    if (!control || control.disabled || !settingsModal.contains(control) || !control.closest(".prefs-page")) return "false";
    var kind = preferenceControlKind(control);
    if (!kind || typeof value !== "string") return "false";
    if (kind === "action" || kind === "choice") {
      if (value !== "") return "false";
      control.click();
    } else {
      if (kind === "toggle") {
        if (value !== "true" && value !== "false") return "false";
        control.checked = value === "true";
      } else {
        if (kind === "select" && !Array.prototype.some.call(control.options, function (option) {
          return !option.disabled && option.value === value;
        })) return "false";
        if ((kind === "number" || kind === "range") && (!value.trim() || !isFinite(Number(value)))) return "false";
        var previous = control.value;
        control.value = value;
        if (kind === "number" && control.value === "") {
          control.value = previous;
          return "false";
        }
      }
      control.dispatchEvent(new Event(kind === "range" ? "input" : "change", { bubbles: true }));
    }
    return JSON.stringify(buildNativePreferences());
  }

  function closeNativePreferences(restoreFocus) {
    if (!nativePreferences || nativeShortcuts) return "false";
    var session = nativePreferences;
    nativePreferences = null;
    updateModalAccessibility();
    if (restoreFocus !== "false" && !modalFrames.length) restoreNativePanelFocus(session);
    return "true";
  }

  function getAboutInfo() {
    var storageBytes = getAutosaveBytes();
    return {
      version: PRODUCT_VERSION,
      build: PRODUCT_BUILD_DATE,
      channel: releaseInfo.channel || "development",
      revision: releaseInfo.sourceRevision || "unavailable",
      resources: releaseInfo.resourceDigest || "unavailable",
      runtime: getRuntimeLabel(),
      packageTarget: PRODUCT_PACKAGE_TARGET,
      currentFile: state.currentFileName || "Untitled document",
      autosave: storageBytes ? formatBytes(storageBytes) + " local" : "Empty",
      recovery: formatStorageDiagnostic(state.storageDiagnostic),
      bridge: hasNativeBridge() ? "Available" : "Unavailable",
    };
  }

  function updateAboutDetails() {
    var info = getAboutInfo();
    document.getElementById("aboutProductName").textContent = PRODUCT_NAME;
    document.getElementById("aboutEngineName").textContent = window.EditorCore.displayName;
    document.getElementById("aboutPublisher").textContent = releaseInfo.publisherDisplayName || "\u2014";
    document.getElementById("aboutPlatform").textContent = releaseInfo.supportedWindows || "\u2014";
    aboutVersion.textContent = info.version;
    document.getElementById("aboutContactBtn").classList.toggle("hidden", !releaseInfo.supportUrl);
    aboutBuild.textContent = info.build;
    var channelKey = { preview: "channelPreview", stable: "channelStable", experimental: "channelExperimental", development: "channelDevelopment" }[info.channel];
    document.getElementById("aboutChannel").textContent = channelKey ? uiDialogText(channelKey) : info.channel;
    document.getElementById("aboutRevision").textContent = info.revision + (releaseInfo.sourceDirty ? " (" + uiDialogText("modifiedSource") + ")" : "");
    document.getElementById("aboutResources").textContent = info.resources;
    aboutRuntime.textContent = info.runtime;
    aboutPackage.textContent = info.packageTarget;
    aboutFile.textContent = state.currentFileName || uiDialogText("aboutUntitled");
    var storageBytes = getAutosaveBytes();
    aboutStorage.textContent = storageBytes ? formatBytes(storageBytes) + " " + uiDialogText("aboutDraftLocal") : uiDialogText("aboutDraftEmpty");
    var recoveryKey = { recovered: "aboutRecovered", migrated: "aboutMigrated", unavailable: "aboutStorageUnavailable", "save-error": "aboutStorageUnavailable" }[(state.storageDiagnostic || {}).status] || "aboutReady";
    aboutRecovery.textContent = uiDialogText(recoveryKey);
    aboutBridge.textContent = uiDialogText(hasNativeBridge() ? "aboutAvailable" : "aboutUnavailable");
  }

  function formatStorageDiagnostic(diagnostic) {
    diagnostic = diagnostic || storageDiagnostic("ready", "Autosave ready");
    if (diagnostic.status === "recovered") return "Recovered invalid autosave";
    if (diagnostic.status === "migrated") return "Migrated welcome autosave";
    if (diagnostic.status === "unavailable" || diagnostic.status === "save-error") return "Storage unavailable";
    return "Ready";
  }

  function openAbout() {
    if (openNativeProductInfo("about", openWebAbout)) return;
    openWebAbout();
  }

  function openWebAbout() {
    updateAboutDetails();
    document.getElementById("aboutStatus").textContent = "";
    showManagedModal(aboutModal, document.getElementById("aboutCloseBtn"));
  }

  function copyVersionInfo() {
    var info = getAboutInfo();
    var text = [PRODUCT_NAME + " " + info.version + " (" + info.channel + ")", info.runtime,
      "Build " + info.build, "Source " + info.revision, "Resources " + info.resources].join("\n");
    var session = nativeProductInfo;
    return copyTextToClipboard(text, "versionCopied").then(function (copied) {
      setAboutStatus(uiDialogText(copied ? "versionCopied" : "clipboardUnavailable"), session);
      return copied;
    });
  }

  function openLicenses() {
    if (openNativeProductInfo("licenses", openWebLicenses)) return;
    openWebLicenses();
  }

  function openWebLicenses() {
    var list = document.getElementById("licenseList");
    var data = window.ZenMDNotices;
    list.innerHTML = "";
    var items = [{ id: "notices", name: uiDialogText("licenseNotices") }].concat(data && data.components || []);
    items.forEach(function (item) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "license-component";
      button.setAttribute("data-license-id", item.id);
      button.setAttribute("aria-controls", "licenseDetail");
      button.textContent = item.name;
      if (item.version) {
        var version = document.createElement("span");
        version.textContent = item.version;
        button.appendChild(version);
      }
      list.appendChild(button);
    });
    selectLicense(data && data.components.length ? data.components[0].id : "notices");
    showManagedModal(document.getElementById("licensesModal"), document.getElementById("licensesCloseBtn"));
  }

  function selectLicense(id) {
    var data = window.ZenMDNotices;
    var component = data && data.components.find(function (item) { return item.id === id; });
    document.getElementById("licenseList").querySelectorAll("button").forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.getAttribute("data-license-id") === id));
    });
    var overview = document.getElementById("licenseOverview");
    var source = document.getElementById("licenseSource");
    var select = document.getElementById("licenseDocument");
    document.getElementById("licenseName").textContent = component ? component.name : uiDialogText("licenseNotices");
    document.getElementById("licenseMeta").textContent = component ? component.version + " · " + component.license : "";
    document.getElementById("licenseMeta").classList.toggle("hidden", !component);
    source.classList.toggle("hidden", !component);
    source.removeAttribute("href");
    select.innerHTML = "";
    select.classList.toggle("hidden", !component);
    document.getElementById("licenseDocumentLabel").classList.toggle("hidden", !component);
    document.getElementById("licenseText").classList.toggle("hidden", !component);
    overview.classList.toggle("hidden", Boolean(component));
    if (component) {
      source.setAttribute("href", component.source);
      component.documents.forEach(function (entry, index) {
        var option = document.createElement("option");
        option.value = String(index);
        option.textContent = entry.file;
        select.appendChild(option);
      });
      select.setAttribute("data-license-id", id);
      showLicenseDocument();
    } else {
      if (data) overview.innerHTML = parseMarkdown(data.notices).html;
      else overview.textContent = uiDialogText("licenseUnavailable");
      overview.scrollTop = 0;
    }
    document.getElementById("licenseDetail").scrollTop = 0;
  }

  function showLicenseDocument() {
    var select = document.getElementById("licenseDocument");
    var component = window.ZenMDNotices.components.find(function (item) { return item.id === select.getAttribute("data-license-id"); });
    var previous = document.getElementById("licenseText");
    var focused = document.activeElement === previous;
    // A different document gets its own scroll container. An unfinished
    // keyboard scroll in the previous document must not move this one.
    var text = previous.cloneNode(false);
    text.textContent = component.documents[Number(select.value)].text;
    previous.parentNode.replaceChild(text, previous);
    if (focused) text.focus();
  }

  function closeAbout() {
    hideManagedModal(aboutModal);
  }

  function openShortcuts() {
    if (nativeShortcuts || nativeProductInfo) return;
    if (!nativeShell.shortcutsEnabled || modalFrames.length || nativeShell.dialogDepth) {
      openWebShortcuts();
      return;
    }
    var session = { fromPreferences: Boolean(nativePreferences), focus: nativePreferences ? null : captureNativePanelFocus() };
    nativeShortcuts = session;
    updateModalAccessibility();
    function fallback() {
      if (nativeShortcuts !== session) return;
      closeNativeShortcuts("true");
      openWebShortcuts();
    }
    callNativeBridge("showNativeShortcuts", buildNativeShortcuts()).then(function (result) {
      if (!result || result.shown !== true) fallback();
    }, fallback);
  }

  function openWebShortcuts() {
    renderShortcutsList();
    showManagedModal(shortcutsModal, document.getElementById("shortcutsCloseBtn"));
  }

  function closeShortcuts() {
    shortcutCaptureId = null;
    hideManagedModal(shortcutsModal);
  }

  function buildNativeShortcuts() {
    return {
      version: 1,
      fromPreferences: nativeShortcuts.fromPreferences,
      title: shortcutsModal.getAttribute("aria-label"),
      closeLabel: document.getElementById("shortcutsCloseBtn").textContent.trim(),
      searchLabel: uiDialogText("shortcutSearch"),
      noResults: uiDialogText("shortcutSearchEmpty"),
      resetLabel: shortcutsResetBtn.textContent.trim(),
      canReset: Object.keys(state.settings && state.settings.shortcuts || {}).length > 0,
      rebindLabel: uiDialogText("shortcutRebindTitle"),
      capturingLabel: uiDialogText("shortcutCapturing"),
      cancelLabel: uiDialogText("cancel"),
      clearLabel: uiDialogText("shortcutClear"),
      unassignedLabel: uiDialogText("shortcutUnassigned"),
      language: getUiLanguage(),
      toggleOnLabel: uiDialogText("toggleOn"),
      toggleOffLabel: uiDialogText("toggleOff"),
      customizedLabel: uiDialogText("shortcutCustomized"),
      dark: effectiveTheme() === "night",
      palette: readNativeThemePalette(),
      groups: shortcutGroups(),
    };
  }

  function changeNativeShortcut(id, binding) {
    if (!nativeShortcuts || typeof binding !== "string" || (binding && !isCapturedShortcut(binding))) return "false";
    var command = commandById(id);
    if (!command || !shortcutIsEditable(command)) return "false";
    setShortcutBinding(command, binding);
    return JSON.stringify(buildNativeShortcuts());
  }

  function resetNativeShortcuts() {
    if (!nativeShortcuts) return "false";
    resetShortcutBindings();
    return JSON.stringify(buildNativeShortcuts());
  }

  function closeNativeShortcuts(restoreFocus) {
    if (!nativeShortcuts) return "false";
    var session = nativeShortcuts;
    nativeShortcuts = null;
    updateModalAccessibility();
    if (restoreFocus !== "false" && session.focus && !modalFrames.length) restoreNativePanelFocus(session.focus);
    return "true";
  }

  function openUserGuide() {
    if (openNativeProductInfo("guide", openWebUserGuide)) return;
    openWebUserGuide();
  }

  function openWebUserGuide() {
    showManagedModal(document.getElementById("userGuideModal"), document.getElementById("userGuideCloseBtn"));
  }

  function closeUserGuide() {
    hideManagedModal(document.getElementById("userGuideModal"));
  }

  function exportSupportReport() {
    var report = JSON.stringify({ product: PRODUCT_NAME, release: releaseInfo, runtime: getRuntimeLabel(),
      packageTarget: PRODUCT_PACKAGE_TARGET, nativeBridge: hasNativeBridge(),
      recovery: formatStorageDiagnostic(state.storageDiagnostic), documentLanguage: getDocumentLanguage(),
      generatedAt: new Date().toISOString() }, null, 2);
    // Deliberately omit document text, title, paths and recent-file access tokens.
    var session = nativeProductInfo;
    function status(key, detail) {
      setSaveStatus(key, detail);
      setAboutStatus(saveState.textContent, session);
    }
    if (hasNativeBridge()) {
      status("reportSaving");
      return callNativeBridge("saveExport", { title: PRODUCT_NAME + "-support-report", text: report, ext: ".json", label: "Support report" }).then(function (result) {
        status(result && result.canceled ? "reportCanceled" : result && result.complete === true ? "reportSaved" : "reportIncomplete");
        return Boolean(result && result.complete === true && !result.canceled);
      }).catch(function (error) {
        status("reportFailed", error.message);
        return false;
      });
    }
    download(PRODUCT_NAME + "-support-report", "json", report, "application/json");
    status("reportDownload");
    return Promise.resolve(false);
  }

  function openNativeProductInfo(page, fallback) {
    if (nativeProductInfo) return true;
    if (!nativeShell.productInfoEnabled || nativeEditorBlocked()) return false;
    var session = {
      id: String(++nativeProductInfoSequence),
      page: page,
      focus: captureNativePanelFocus(),
    };
    nativeProductInfo = session;
    document.getElementById("aboutStatus").textContent = "";
    updateModalAccessibility();
    function refused() {
      if (nativeProductInfo !== session) return;
      closeNativeProductInfo("true");
      fallback();
    }
    callNativeBridge("showNativeProductInfo", buildNativeProductInfo(session)).then(function (result) {
      if (!result || result.shown !== true) refused();
    }, refused);
    return true;
  }

  function closeNativeProductInfo(restoreFocus) {
    if (!nativeProductInfo) return "false";
    var session = nativeProductInfo;
    nativeProductInfo = null;
    updateModalAccessibility();
    if (restoreFocus !== "false" && !modalFrames.length) restoreNativePanelFocus(session.focus);
    return "true";
  }

  function setAboutStatus(text, session) {
    if (session && session !== nativeProductInfo) return;
    document.getElementById("aboutStatus").textContent = text;
    if (session) callNativeBridge("updateNativeProductInfo", { session: session.id, status: text }).catch(function () {});
  }

  function nativeInfoFacts(container) {
    return Array.prototype.map.call(container.querySelectorAll("dt"), function (label) {
      return { label: label.textContent.trim(), value: label.nextElementSibling.textContent.trim() };
    });
  }

  function nativeInfoSections(container) {
    var sections = [];
    var section = null;
    Array.prototype.forEach.call(container.children, function (node) {
      if (/^H[1-6]$/.test(node.tagName) || !section) {
        section = { title: /^H[1-6]$/.test(node.tagName) ? node.textContent.trim() : "", paragraphs: [], links: [] };
        sections.push(section);
        if (section.title) return;
      }
      var list = node.querySelectorAll("li");
      if (list.length) {
        Array.prototype.forEach.call(list, function (item) { section.paragraphs.push(item.textContent.trim()); });
      } else if (node.textContent.trim()) {
        section.paragraphs.push(node.textContent.trim());
      }
      Array.prototype.forEach.call(node.querySelectorAll("a[href]"), function (link) {
        var url = link.getAttribute("href");
        if (/^https?:\/\//i.test(url)) section.links.push({ title: link.textContent.trim(), url: url });
      });
    });
    return sections;
  }

  function buildNativeProductInfo(session) {
    var data = window.ZenMDNotices;
    var overview = document.createElement("div");
    if (data) overview.innerHTML = parseMarkdown(data.notices).html;
    else overview.textContent = uiDialogText("licenseUnavailable");
    var noticeSections = data ? nativeInfoSections(overview) : [{ title: "", paragraphs: [overview.textContent], links: [] }];
    var components = [{ id: "notices", name: uiDialogText("licenseNotices"), meta: "", source: "", overview: noticeSections, documents: [] }];
    if (data) data.components.forEach(function (entry) {
      components.push({
        id: entry.id,
        name: entry.name,
        meta: entry.version + " · " + entry.license,
        source: entry.source,
        documents: entry.documents.map(function (item) { return { title: item.file, text: item.text }; }),
      });
    });
    session.sourceLinks = components.reduce(function (links, entry) {
      if (entry.source) links.push(entry.source);
      (entry.overview || []).forEach(function (section) {
        section.links.forEach(function (link) { links.push(link.url); });
      });
      return links;
    }, []);
    var actions = [["guide", "aboutGuideBtn"], ["licenses", "aboutLicensesBtn"], ["copyVersion", "aboutCopyBtn"], ["supportReport", "aboutSupportBtn"]];
    if (releaseInfo.supportUrl) actions.push(["contactSupport", "aboutContactBtn"]);
    updateAboutDetails();
    return {
      version: 1,
      session: session.id,
      page: session.page,
      language: getUiLanguage(),
      toggleOnLabel: uiDialogText("toggleOn"),
      toggleOffLabel: uiDialogText("toggleOff"),
      dark: effectiveTheme() === "night",
      palette: readNativeThemePalette(),
      closeLabel: document.getElementById("aboutCloseBtn").textContent.trim(),
      about: {
        title: aboutModal.getAttribute("aria-label"),
        product: PRODUCT_NAME,
        subtitle: aboutModal.querySelector(".about-hero p").textContent.trim(),
        facts: nativeInfoFacts(aboutModal.querySelector(".about-grid")),
        engine: {
          name: document.getElementById("aboutEngineName").textContent.trim(),
          description: aboutModal.querySelector(".about-engine p").textContent.trim(),
        },
        sections: Array.prototype.reduce.call(aboutModal.querySelectorAll(".about-section"), function (sections, node) {
          return sections.concat(nativeInfoSections(node));
        }, []),
        actions: actions.map(function (item) { return { id: item[0], label: document.getElementById(item[1]).textContent.trim() }; }),
        diagnosticsLabel: document.getElementById("aboutDiagnosticsBtn").textContent.trim(),
        diagnosticsExpanded: document.getElementById("aboutDiagnosticsBtn").getAttribute("aria-expanded") === "true",
        diagnostics: nativeInfoFacts(document.getElementById("aboutDiagnostics")),
        affiliation: aboutModal.querySelector(".about-affiliation").textContent.trim(),
        status: document.getElementById("aboutStatus").textContent,
      },
      licenses: {
        title: document.getElementById("licensesTitle").textContent.trim(),
        intro: document.getElementById("licensesIntro").textContent.trim(),
        componentLabel: document.getElementById("licenseList").getAttribute("aria-label"),
        documentLabel: document.getElementById("licenseDocumentLabel").textContent.trim(),
        sourceLabel: document.getElementById("licenseSource").textContent.trim(),
        textLabel: document.getElementById("licenseText").getAttribute("aria-label"),
        selectedComponent: (components[1] || components[0]).id,
        components: components,
      },
      guide: {
        title: document.getElementById("userGuideTitle").textContent.trim(),
        sections: nativeInfoSections(document.querySelector(".user-guide-content")),
      },
    };
  }

  function refreshNativeProductInfo() {
    if (nativeProductInfo) {
      callNativeBridge("updateNativeProductInfo", { session: nativeProductInfo.id, model: buildNativeProductInfo(nativeProductInfo) }).catch(function () {});
    }
  }

  function invokeProductInfoAction(id, value) {
    if (!nativeProductInfo || nativeShell.dialogDepth) return "false";
    if (id === "copyVersion" && value === "") copyVersionInfo();
    else if (id === "supportReport" && value === "") exportSupportReport();
    else if (id === "contactSupport" && value === "" && releaseInfo.supportUrl) openExternalLink(releaseInfo.supportUrl);
    else if (id === "openSource") {
      if (!nativeProductInfo.sourceLinks || nativeProductInfo.sourceLinks.indexOf(value) < 0) return "false";
      openExternalLink(value);
    } else if (id === "toggleDiagnostics" && (value === "true" || value === "false")) {
      var toggle = document.getElementById("aboutDiagnosticsBtn");
      if (toggle.getAttribute("aria-expanded") !== value) toggle.click();
    } else return "false";
    return "true";
  }

  function modalFocusables(modal) {
    return Array.prototype.filter.call(modal.querySelectorAll("button, input, select, textarea, a[href], [tabindex], [contenteditable=true]"), function (element) {
      return !element.disabled && element.tabIndex >= 0 && element.getClientRects().length && !element.closest(".hidden");
    });
  }

  function updateModalAccessibility() {
    var top = modalFrames.length ? modalFrames[modalFrames.length - 1].modal : null;
    if (top || nativePreferences || nativeShortcuts || nativeProductInfo) app.setAttribute("aria-hidden", "true");
    else app.removeAttribute("aria-hidden");
    modalFrames.forEach(function (frame, index) {
      frame.modal.setAttribute("aria-hidden", frame.modal === top ? "false" : "true");
      frame.modal.style.zIndex = String(1000 + index);
    });
    if (nativePreferences && nativePreferences.companionVisible !== Boolean(top)) {
      nativePreferences.companionVisible = Boolean(top);
      callNativeBridge("setNativePreferencesCompanion", { visible: Boolean(top) }).catch(function () {});
    }
    scheduleNativeShellSync();
  }

  function captureManagedFocus() {
    var selection = window.getSelection();
    var active = document.activeElement;
    return {
      active: active,
      sourceSelection: active === input ? [input.selectionStart, input.selectionEnd, input.selectionDirection] : null,
      range: active && preview.contains(active) && selection && selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null,
    };
  }

  function captureNativePanelFocus() {
    flushEditorInput();
    var focus = captureManagedFocus();
    return {
      focus: focus,
      epoch: state.documentEpoch,
      mode: state.mode,
      visual: focus.active && preview.contains(focus.active) ? window.EditorCore.selection.capture(preview) : null,
    };
  }

  function restoreNativePanelFocus(session) {
    var sameDocument = session.epoch === state.documentEpoch && session.mode === state.mode;
    restoreManagedFocus(sameDocument ? session.focus : {}, null);
    if (sameDocument && session.visual) window.EditorCore.selection.restore(preview, session.visual, true);
  }

  function showManagedModal(modal, initial) {
    if (!modalFrames.some(function (frame) { return frame.modal === modal; })) {
      var frame = captureManagedFocus();
      frame.modal = modal;
      frame.backTarget = String(++webBackTargetSequence);
      modalFrames.push(frame);
    }
    modal.classList.remove("hidden");
    modal.setAttribute("tabindex", "-1");
    updateModalAccessibility();
    (initial || modalFocusables(modal)[0] || modal).focus();
  }

  function hideManagedModal(modal) {
    var index = -1;
    modalFrames.forEach(function (frame, i) { if (frame.modal === modal) index = i; });
    if (index < 0) return;
    var wasTop = index === modalFrames.length - 1;
    var frame = modalFrames.splice(index, 1)[0];
    modal.classList.add("hidden");
    modal.removeAttribute("aria-hidden");
    modal.style.zIndex = "";
    updateModalAccessibility();
    if (!wasTop) return;
    var top = modalFrames.length ? modalFrames[modalFrames.length - 1].modal : null;
    if (!top && nativePreferences) return;
    restoreManagedFocus(frame, top);
  }

  function restoreManagedFocus(frame, top) {
    var target = frame.active;
    if (!target || !document.documentElement.contains(target) || target.closest(".hidden") || (top && !top.contains(target))) {
      target = top ? (modalFocusables(top)[0] || top) : (state.mode === "write" ? preview : input);
    }
    target.focus();
    if (frame.sourceSelection && target === input) input.setSelectionRange(frame.sourceSelection[0], frame.sourceSelection[1], frame.sourceSelection[2]);
    if (frame.range && target === frame.active && document.documentElement.contains(frame.range.startContainer) && document.documentElement.contains(frame.range.endContainer)) {
      var selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(frame.range);
    }
  }

  function dismissManagedModal(modal) {
    if (modal === dialogModal) finishDialog(dialogCancelValue);
    else if (modal === shortcutsModal) closeShortcuts();
    else hideManagedModal(modal);
  }

  function webModalBackTarget() {
    if (nativeShell.dialogDepth || nativeShortcuts || nativeProductInfo) return "";
    var frame = modalFrames[modalFrames.length - 1];
    if (frame) return frame.backTarget;
    return !nativePreferences && state.sidePanelDrawer ? state.sidePanelDrawer.backTarget : "";
  }

  function dismissWebModal(target) {
    if (!nativeShell.enabled) return "";
    var current = webModalBackTarget();
    if (!target || target !== current) return current;
    if (shortcutCaptureId !== null) cancelShortcutCapture();
    else if (modalFrames.length) dismissManagedModal(modalFrames[modalFrames.length - 1].modal);
    else setSidePanelOpen(state.sidePanelDrawer.panel, false);
    return webModalBackTarget();
  }

  function handleModalKeydown(event) {
    if (!modalFrames.length || event.defaultPrevented) return;
    var modal = modalFrames[modalFrames.length - 1].modal;
    if (event.key === "Escape") {
      if (shortcutCaptureId !== null) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dismissManagedModal(modal);
    } else if (event.key === "Tab") {
      var controls = modalFocusables(modal);
      var index = controls.indexOf(document.activeElement);
      event.preventDefault();
      event.stopPropagation();
      if (!controls.length) modal.focus();
      else controls[index < 0 ? (event.shiftKey ? controls.length - 1 : 0) : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length].focus();
    }
  }

  function constrainModalFocus(event) {
    if (!modalFrames.length) return;
    var modal = modalFrames[modalFrames.length - 1].modal;
    if (!modal.contains(event.target)) (modalFocusables(modal)[0] || modal).focus();
  }

  function shortcutIsEditable(command) {
    var custom = state.settings && state.settings.shortcuts;
    return Boolean(command.shortcut || (custom && Object.prototype.hasOwnProperty.call(custom, command.id)));
  }

  function shortcutGroups() {
    var groups = [];
    var grouped = Object.create(null);
    var custom = state.settings && state.settings.shortcuts;
    commands.forEach(function (command) {
      if (!shortcutIsEditable(command)) return;
      var groupName = commandGroup(command);
      if (!grouped[groupName]) {
        grouped[groupName] = { label: groupName, commands: [] };
        groups.push(grouped[groupName]);
      }
      grouped[groupName].commands.push({
        id: command.id,
        label: commandLabel(command),
        shortcut: commandShortcutText(command),
        defaultShortcut: command.shortcut,
        customized: Boolean(custom && Object.prototype.hasOwnProperty.call(custom, command.id))
      });
    });
    return groups;
  }

  function renderShortcutsList() {
    var html = "";
    var rebindTitle = uiDialogText("shortcutRebindTitle");
    var capturingText = uiDialogText("shortcutCapturing");
    shortcutGroups().forEach(function (group) {
      html += '<div class="shortcut-group"><div class="section-title">' + escapeHtml(group.label) + "</div>";
      group.commands.forEach(function (command) {
        var capturing = shortcutCaptureId === command.id;
        html += '<div class="shortcut-row"><span class="shortcut-label">' + escapeHtml(command.label) +
          '</span><button type="button" class="shortcut-key shortcut-rebind' + (capturing ? " capturing" : "") +
          '" data-shortcut-id="' + escapeAttr(command.id) + '" title="' + escapeAttr(rebindTitle) + '">' +
          (capturing ? escapeHtml(capturingText) : (command.shortcut ? escapeHtml(command.shortcut) : "\u2014")) +
          "</button></div>";
      });
      html += "</div>";
    });
    shortcutsList.innerHTML = html;
    if (shortcutsResetBtn) {
      shortcutsResetBtn.disabled = Object.keys((state.settings && state.settings.shortcuts) || {}).length === 0;
    }
  }

  function getRuntimeLabel() {
    if (hasNativeBridge()) return "UWP WebView";
    if (window.location.protocol === "file:") return "Local browser";
    return "Browser";
  }

  function getAutosaveBytes() {
    try {
      var value = localStorage.getItem(STORAGE_KEY) || "";
      return value.length * 2;
    } catch (error) {
      return 0;
    }
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) {
      var kb = bytes / 1024;
      return (kb < 10 ? kb.toFixed(1) : Math.round(kb)) + " KB";
    }
    var mb = bytes / (1024 * 1024);
    return (mb < 10 ? mb.toFixed(1) : Math.round(mb)) + " MB";
  }

  function documentSignature() {
    return (docTitle.value || "") + "\u0000" + input.value.replace(/\r\n?/g, "\n");
  }

  function restorePersistedSignature(stored, current) {
    if (stored == null || stored === "") return current;
    if (typeof stored === "string") return stored;
    if (!Array.isArray(stored)) return null;
    var parts = [];
    for (var i = 0; i < stored.length; i += 1) {
      var part = stored[i];
      if (typeof part === "string") {
        parts.push(part);
        continue;
      }
      if (!Array.isArray(part) || part.length !== 2 || !Number.isInteger(part[0]) ||
          !Number.isInteger(part[1]) || part[0] < 0 || part[1] <= 0 || part[1] > current.length - part[0]) {
        return null;
      }
      parts.push(current.slice(part[0], part[0] + part[1]));
    }
    try {
      var restored = parts.join("");
      return restored.indexOf("\u0000") < 0 ? null : restored;
    } catch (error) {
      // A damaged record can describe a string larger than the host can allocate.
      return null;
    }
  }

  function compactPersistedSignature(persisted, current) {
    if (!persisted || persisted === current) return undefined;
    var sharedLimit = Math.min(persisted.length, current.length);
    var prefixLength = 0;
    while (prefixLength < sharedLimit && persisted.charCodeAt(prefixLength) === current.charCodeAt(prefixLength)) {
      prefixLength += 1;
    }
    var suffixLength = 0;
    while (suffixLength < sharedLimit - prefixLength &&
        persisted.charCodeAt(persisted.length - suffixLength - 1) === current.charCodeAt(current.length - suffixLength - 1)) {
      suffixLength += 1;
    }
    // The draft already stores its complete text. Reuse its unchanged
    // ranges, including large embedded images between independent edits.
    var parts = [];
    function appendRange(start, length) {
      var previous = parts[parts.length - 1];
      if (Array.isArray(previous) && previous[0] + previous[1] === start) {
        previous[1] += length;
      } else {
        parts.push([start, length]);
      }
    }
    if (prefixLength) appendRange(0, prefixLength);
    var chunkLength = 64 * 1024;
    var position = prefixLength;
    var end = persisted.length - suffixLength;
    var nextMatch = prefixLength;
    for (; position + chunkLength <= end; position += chunkLength) {
      var chunk = persisted.slice(position, position + chunkLength);
      var match = current.startsWith(chunk, nextMatch) ? nextMatch : current.indexOf(chunk);
      if (match < 0) {
        parts.push(chunk);
      } else {
        appendRange(match, chunkLength);
        nextMatch = match + chunkLength;
      }
    }
    if (position < end) parts.push(persisted.slice(position, end));
    if (suffixLength) appendRange(current.length - suffixLength, suffixLength);
    return parts.some(Array.isArray) ? parts : persisted;
  }

  function updateDirtyState() {
    state.dirty = state.requiresFileSave || Boolean(state.lastPersistedSignature && documentSignature() !== state.lastPersistedSignature);
    app.setAttribute("data-dirty", state.dirty ? "true" : "false");
    docTitle.classList.toggle("is-dirty", state.dirty);
    saveState.classList.toggle("is-dirty", state.dirty);
    refreshSaveStatusTooltip();
    syncWindowTitle();
  }

  function normalizeWindowTitleText(value, fallback) {
    // Strip control characters from native and browser window captions.
    // eslint-disable-next-line no-control-regex
    var text = String(value || "").replace(/[\u0000\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
    if (!text) text = fallback;
    if (text.length > 96) text = text.slice(0, 93) + "...";
    return text;
  }

  function getDisplayDocumentTitle() {
    return normalizeWindowTitleText(docTitle.value || state.currentFileName, "Untitled document");
  }

  function formatWindowTitle() {
    var marker = state.dirty ? "* " : "";
    return marker + getDisplayDocumentTitle() + " - " + PRODUCT_NAME;
  }

  function formatNativeWindowTitle() {
    // The UWP host renders the caption as "<ApplicationView.Title> - <app
    // display name>", so the native title must not repeat the product name
    // that document.title already carries for browser tabs.
    var marker = state.dirty ? "* " : "";
    return marker + getDisplayDocumentTitle();
  }

  function syncWindowTitle() {
    scheduleNativeShellSync();
    var title = formatWindowTitle();
    if (document.title !== title) document.title = title;
    if (state.lastBrowserWindowTitle !== title) state.lastBrowserWindowTitle = title;
    var nativeTitle = formatNativeWindowTitle();
    if (!hasNativeBridge() || state.lastNativeWindowTitle === nativeTitle) return;
    state.lastNativeWindowTitle = nativeTitle;
    callNativeBridge("setWindowTitle", { title: nativeTitle }).catch(function () {
      state.lastNativeWindowTitle = "";
    });
  }

  var NATIVE_THEME_FALLBACKS = {
    "typora:github": {
      panel: "#ffffff", panelAlt: "#fafafa", bg: "#ffffff", hover: "#f2f2f2",
      ink: "#333333", muted: "#777777", line: "#e5e5e5", lineSoft: "#eeeeee",
      accent: "#4183c4", accentInk: "#ffffff", gold: "#b08800"
    },
    "typora:night": {
      panel: "#363b40", panelAlt: "#2e3338", bg: "#363b40", hover: "#43494f",
      ink: "#c8ccd0", muted: "#8d949a", line: "#4a5055", lineSoft: "#43494f",
      accent: "#4e9acf", accentInk: "#10231f", gold: "#c69026"
    },
    "typora:newsprint": {
      panel: "#fdfcf9", panelAlt: "#ece9e2", bg: "#f3f2ee", hover: "#e3dfd5",
      ink: "#1f0909", muted: "#6b5f52", line: "#d9d4c7", lineSoft: "#e2ddd2",
      accent: "#7c5c31", accentInk: "#ffffff", gold: "#8a6d2f"
    },
    "typora:pixyll": {
      panel: "#ffffff", panelAlt: "#f8f8f8", bg: "#ffffff", hover: "#efefef",
      ink: "#333333", muted: "#8a8a8a", line: "#dddddd", lineSoft: "#ececec",
      accent: "#4a90d9", accentInk: "#ffffff", gold: "#b07d2b"
    },
    "obsidian:github": {
      panel: "#ffffff", panelAlt: "#f2f3f5", bg: "#ffffff", hover: "#ececee",
      ink: "#222222", muted: "#5c5c5c", line: "#e3e3e3", lineSoft: "#e9e9ea",
      accent: "#8b6cef", accentInk: "#ffffff", gold: "#b08800"
    },
    "obsidian:night": {
      panel: "#1e1e1e", panelAlt: "#161616", bg: "#1e1e1e", hover: "#2a2a2a",
      ink: "#dadada", muted: "#999999", line: "#2a2a2a", lineSoft: "#262626",
      accent: "#8b6cef", accentInk: "#ffffff", gold: "#c69026"
    },
    "obsidian:newsprint": {
      panel: "#fdfcf9", panelAlt: "#ece9e2", bg: "#f3f2ee", hover: "#e3dfd5",
      ink: "#1f0909", muted: "#6b5f52", line: "#d9d4c7", lineSoft: "#e2ddd2",
      accent: "#8b6cef", accentInk: "#ffffff", gold: "#8a6d2f"
    },
    "obsidian:pixyll": {
      panel: "#ffffff", panelAlt: "#f8f8f8", bg: "#ffffff", hover: "#efefef",
      ink: "#333333", muted: "#8a8a8a", line: "#dddddd", lineSoft: "#ececec",
      accent: "#8b6cef", accentInk: "#ffffff", gold: "#b07d2b"
    }
  };

  function normalizeHexColor(value, fallback) {
    var text = String(value || "").trim();
    if (!text) return fallback;
    var shortHex = /^#([0-9a-f]{3})$/i.exec(text);
    if (shortHex) {
      var s = shortHex[1].toLowerCase();
      return "#" + s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2);
    }
    if (/^#[0-9a-f]{6}$/i.test(text)) return text.toLowerCase();
    var rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(text);
    if (rgb) {
      var hexByte = function (num) {
        var clamped = Math.max(0, Math.min(255, Number(num) || 0));
        var str = clamped.toString(16);
        return str.length < 2 ? "0" + str : str;
      };
      return "#" + hexByte(rgb[1]) + hexByte(rgb[2]) + hexByte(rgb[3]);
    }
    return fallback;
  }

  function readNativeThemePalette() {
    var theme = effectiveTheme();
    var uiStyle = state.uiStyle === "obsidian" ? "obsidian" : "typora";
    var fallback = NATIVE_THEME_FALLBACKS[uiStyle + ":" + theme] || NATIVE_THEME_FALLBACKS["typora:github"];
    var computed = null;
    try {
      if (typeof window.getComputedStyle === "function") {
        computed = window.getComputedStyle(document.documentElement);
      }
    } catch (error) {
      computed = null;
    }
    var readVar = function (cssName, key) {
      var raw = computed && typeof computed.getPropertyValue === "function" ? computed.getPropertyValue(cssName) : "";
      return normalizeHexColor(raw, fallback[key]);
    };
    return {
      panel: readVar("--panel", "panel"),
      panelAlt: readVar("--panel-alt", "panelAlt"),
      bg: readVar("--bg", "bg"),
      hover: readVar("--hover", "hover"),
      ink: readVar("--ink", "ink"),
      muted: readVar("--muted", "muted"),
      line: readVar("--line", "line"),
      lineSoft: readVar("--line-soft", "lineSoft"),
      accent: readVar("--accent", "accent"),
      accentInk: readVar("--accent-ink", "accentInk"),
      gold: readVar("--gold", "gold"),
      accentMode: (state.settings && state.settings.accentMode === "system") ? "system" : "typelle",
    };
  }

  var legacyWebThemeAvailable;
  var legacyWebContrastQueries = [];
  var legacyWebThemeKey = "";
  var legacyWebThemeStyle = null;

  function syncLegacyWebTheme() {
    if (legacyWebThemeAvailable === undefined) {
      legacyWebThemeAvailable = typeof window.matchMedia === "function" &&
        !(window.CSS && typeof window.CSS.supports === "function" && window.CSS.supports("--ink", "black"));
      if (legacyWebThemeAvailable) {
        legacyWebContrastQueries = ["(-ms-high-contrast: active)", "(forced-colors: active)"].map(function (query) {
          var media = window.matchMedia(query);
          if (typeof media.addListener === "function") media.addListener(syncLegacyWebTheme);
          return media;
        });
      }
    }
    if (!legacyWebThemeAvailable) return;

    var highContrast = legacyWebContrastQueries.some(function (media) { return media.matches; });
    var theme = effectiveTheme();
    var key = highContrast ? "" : state.uiStyle + ":" + theme;
    if (key === legacyWebThemeKey) return;
    legacyWebThemeKey = key;
    if (highContrast) {
      legacyWebThemeStyle.textContent = "";
      return;
    }

    if (!legacyWebThemeStyle) {
      legacyWebThemeStyle = document.createElement("style");
      legacyWebThemeStyle.id = "legacy-web-theme";
      legacyWebThemeStyle.media = "screen";
      document.head.appendChild(legacyWebThemeStyle);
    }

    // EdgeHTML 14 drops var() declarations. Limit the palette to screen surfaces
    // and their controls, using the same validated colors as the native shell.
    var palette = readNativeThemePalette();
    var popovers = ".preview-pane > [role='dialog']";
    var popupSurfaces = ".modal-panel, .menu-panel, .context-menu, .floating-menu, .table-picker, " +
      ".editor-pane > [role='toolbar'], " + popovers;
    var fields = ".search-grid > input, .search-grid > button, .modal-panel input[type='text'], " +
      ".modal-panel input[type='search'], .modal-panel input[type='number'], .modal-panel select, " +
      ".dialog-actions button, .settings-header button, " +
      popovers + " input, " + popovers + " textarea, " + popovers + " select";
    function surface(selectors, background) {
      return selectors + " { background-color: " + background + "; color: " + palette.ink + "; }";
    }

    legacyWebThemeStyle.textContent = [
      surface("body, #markdownInput", palette.bg),
      surface(".side-panel, .line-gutter, .editor-toolbar, .prefs-nav", palette.panelAlt),
      surface(".menubar, .statusbar, " + popupSurfaces, palette.panel),
      surface(fields, palette.panel),
      popupSurfaces + ", " + fields + " { border-color: " + palette.line + "; }",
      ".side-panel { border-color: " + palette.lineSoft + "; }",
      surface(".outline-item:hover, .outline-item.active, .command-item.active, .slash-item.active, " +
        ".menu-item:hover, .menu-item:focus, .dialog-actions button.dialog-primary", palette.hover),
      ".panel-tabs button.active, .dialog-actions button.dialog-primary { border-color: " + palette.accent + "; }",
      ".menu-item:hover, .menu-item:focus { outline-color: " + palette.accent + "; }",
      theme === "night" ? ".markdown-body a, .modal-panel a { color: inherit; text-decoration: underline; }" : ""
    ].join("\n");
  }

  function syncNativeTitleBarTheme() {
    if (!hasNativeBridge()) return;
    var theme = effectiveTheme();
    var uiStyle = state.uiStyle === "obsidian" ? "obsidian" : "typora";
    var accentMode = (state.settings && state.settings.accentMode === "system") ? "system" : "typelle";
    var cacheKey = theme + ":" + uiStyle + ":" + accentMode;
    if (state.lastNativeTitleBarTheme === cacheKey) return;
    state.lastNativeTitleBarTheme = cacheKey;
    callNativeBridge("setTitleBarTheme", {
      theme: theme,
      dark: theme === "night",
      uiStyle: uiStyle,
      palette: readNativeThemePalette(),
    }).catch(function () {
      state.lastNativeTitleBarTheme = "";
    });
    if (nativeShortcuts) callNativeBridge("refreshNativeShortcuts").catch(function () {});
    refreshNativeProductInfo();
  }

  function markDocumentPersisted(fileName, token, snapshot) {
    state.requiresFileSave = false;
    if (fileName) {
      state.currentFileName = fileName;
      if (!snapshot || docTitle.value === snapshot.title) docTitle.value = fileName.replace(/\.(md|markdown|txt)$/i, "");
    }
    if (fileName && token) addRecentDocument(fileName, token);
    state.nativeFileBound = Boolean(fileName && token);
    state.nativeFileToken = token || "";
    state.reloadFileToken = state.nativeFileToken;
    state.lastPersistedSignature = snapshot
      ? (fileName ? fileName.replace(/\.(md|markdown|txt)$/i, "") : snapshot.title) + "\u0000" + snapshot.markdown.replace(/\r\n?/g, "\n")
      : documentSignature();
    updateDirtyState();
    saveNow();
  }

  // In-page dialogs replace window.confirm/prompt: the EdgeHTML WebView
  // suppresses native script dialogs, which silently broke 新建/打开/重置.
  var dialogModal = document.getElementById("dialogModal");
  var dialogTitle = document.getElementById("dialogTitle");
  var dialogMessage = document.getElementById("dialogMessage");
  var dialogActions = document.getElementById("dialogActions");
  var dialogInputWrap = document.getElementById("dialogInputWrap");
  var dialogInput = document.getElementById("dialogInput");
  var dialogResolve = null;
  var dialogPrimaryValue = true;
  var dialogCancelValue = null;

  function showWebDialog(options) {
    return new Promise(function (resolve) {
      if (dialogResolve) dialogResolve(null);
      dialogResolve = resolve;
      var buttons = options.buttons || [{ label: uiDialogText("ok"), value: true }];
      dialogPrimaryValue = buttons[0].value;
      dialogCancelValue = buttons[buttons.length - 1].value;
      if (dialogTitle) {
        if (options.title) {
          dialogTitle.textContent = options.title;
          dialogTitle.classList.remove("hidden");
          dialogModal.setAttribute("aria-labelledby", "dialogTitle");
          dialogModal.removeAttribute("aria-label");
        } else {
          dialogTitle.textContent = "";
          dialogTitle.classList.add("hidden");
          dialogModal.removeAttribute("aria-labelledby");
          dialogModal.setAttribute("aria-label", uiMarkupText("dialog.label"));
        }
      }
      dialogMessage.textContent = options.message || "";
      dialogActions.innerHTML = "";
      buttons.forEach(function (button) {
        var el = document.createElement("button");
        el.type = "button";
        el.textContent = button.label;
        if (button.primary) el.className = "dialog-primary";
        el.addEventListener("click", function () {
          finishDialog(button.value);
        });
        dialogActions.appendChild(el);
      });
      if (options.input) {
        dialogInputWrap.classList.remove("hidden");
        dialogInput.value = options.inputValue || "";
        dialogInput.setAttribute("aria-label", options.inputLabel || options.message || uiMarkupText("dialog.input"));
        window.setTimeout(function () { if (dialogResolve && modalFrames.length && modalFrames[modalFrames.length - 1].modal === dialogModal) dialogInput.focus(); }, 30);
      } else {
        dialogInputWrap.classList.add("hidden");
      }
      dialogModal.setAttribute("aria-describedby", "dialogMessage");
      showManagedModal(dialogModal, options.input ? dialogInput : dialogActions.querySelector("button"));
    });
  }

  function showDialog(options) {
    options = options || {};
    var buttons = options.buttons || [{ label: uiDialogText("ok"), value: true }];
    var cancelValue = buttons[buttons.length - 1].value;
    if (nativeShell.enabled && hasNativeBridge()) {
      flushEditorInput();
      captureNativeShellSelection();
      var snap = {
        epoch: state.documentEpoch,
        mode: state.mode,
        selection: nativeShell.selection,
        active: document.activeElement,
      };
      nativeShell.dialogDepth += 1;
      scheduleNativeShellSync();
      return callNativeBridge("showNativeDialog", {
        title: options.title || PRODUCT_NAME,
        message: options.message || "",
        input: Boolean(options.input),
        inputValue: options.inputValue || "",
        inputLabel: options.inputLabel || options.message || "",
        dark: effectiveTheme() === "night",
        language: getUiLanguage(),
        palette: readNativeThemePalette(),
        buttons: buttons.map(function (button, index) {
          return { index: index, label: button.label, primary: Boolean(button.primary) };
        }),
      }).then(function (result) {
        nativeShell.dialogDepth = Math.max(0, nativeShell.dialogDepth - 1);
        scheduleNativeShellSync();
        if (!result || result.fallback === true) return showWebDialog(options);
        if (options.restoreEditorFocus !== false && !nativeEditorBlocked() &&
            snap.epoch === state.documentEpoch && snap.mode === state.mode) {
          if (state.mode === "write") {
            preview.focus();
            if (snap.selection && snap.selection.visual) {
              window.EditorCore.selection.restore(preview, snap.selection.visual, true);
            }
          } else if (state.mode === "source") {
            input.focus();
            if (snap.selection) {
              input.setSelectionRange(snap.selection.start, snap.selection.end, snap.selection.direction);
            }
          }
        } else if (modalFrames.length && !nativeShell.dialogDepth) {
          var topModal = modalFrames[modalFrames.length - 1].modal;
          var restoreTarget = snap.active && topModal.contains(snap.active)
            ? snap.active
            : (modalFocusables(topModal)[0] || topModal);
          if (restoreTarget && typeof restoreTarget.focus === "function") restoreTarget.focus();
        }
        if (result.canceled) return cancelValue;
        if (typeof result.buttonIndex === "number" && result.buttonIndex >= 0 && result.buttonIndex < buttons.length) {
          if (options.input) dialogInput.value = typeof result.inputValue === "string" ? result.inputValue : "";
          return buttons[result.buttonIndex].value;
        }
        return cancelValue;
      }).catch(function () {
        nativeShell.dialogDepth = Math.max(0, nativeShell.dialogDepth - 1);
        scheduleNativeShellSync();
        return showWebDialog(options);
      });
    }
    return showWebDialog(options);
  }

  function finishDialog(value) {
    var resolve = dialogResolve;
    dialogResolve = null;
    hideManagedModal(dialogModal);
    if (resolve) resolve(value);
  }

  function showPromptDialog(message, defaultValue, title) {
    return showDialog({
      title: title || "",
      message: message,
      input: true,
      inputValue: defaultValue,
      buttons: [
        { label: uiDialogText("ok"), value: true, primary: true },
        { label: uiDialogText("cancel"), value: null }
      ]
    }).then(function (accepted) {
      return accepted ? dialogInput.value : null;
    });
  }

  function confirmDialog(message, okLabel, title) {
    return showDialog({
      title: title || uiDialogText("titleConfirm"),
      message: message,
      buttons: [
        { label: okLabel || uiDialogText("ok"), value: true, primary: true },
        { label: uiDialogText("cancel"), value: false }
      ]
    });
  }

  function confirmDiscardChanges() {
    flushEditorInput();
    updateDirtyState();
    if (!state.dirty) return Promise.resolve(true);
    var epoch = state.documentEpoch;
    var signature = documentSignature();
    return showDialog({
      title: uiDialogText("titleSaveChanges"),
      message: uiDialogText("discardPrompt"),
      buttons: [
        { label: uiDialogText("save"), value: "save", primary: true },
        { label: uiDialogText("discard"), value: "discard" },
        { label: uiDialogText("cancel"), value: "cancel" }
      ]
    }).then(function (choice) {
      if (epoch !== state.documentEpoch) return false;
      if (choice === "save") return handleSaveClick().then(function (saved) {
        flushEditorInput();
        updateDirtyState();
        return saved && epoch === state.documentEpoch && !state.dirty;
      });
      return choice === "discard" && signature === documentSignature();
    });
  }

  function handleBeforeUnload(event) {
    flushEditorInput();
    updateDirtyState();
    if (!state.dirty) return undefined;
    event.preventDefault();
    event.returnValue = "";
    return "";
  }

  function getNativeNotifier() {
    if (window.MarkdownStudioNativeHost && typeof window.MarkdownStudioNativeHost.notify === "function") {
      return window.MarkdownStudioNativeHost.notify.bind(window.MarkdownStudioNativeHost);
    }
    if (window.external && "notify" in window.external) {
      return function (message) {
        window.external.notify(message);
      };
    }
    return null;
  }

  function hasNativeBridge() {
    return !!getNativeNotifier();
  }

  function bridgeReadyCheck() {
    if (!hasNativeBridge()) return Promise.resolve(false);
    return callNativeBridge("bridgeReadyCheck").then(function (result) {
      var ready = Boolean(result && result.ready);
      if (ready) recoverDocumentWindows();
      nativeBridge.debugFileSelfTest = ready && result.debugFileSelfTest === true;
      settingsDebug.disabled = !nativeBridge.debugFileSelfTest;
      settingsDebug.parentElement.classList.toggle("hidden", settingsDebug.disabled);
      return ready;
    }).catch(function () {
      return false;
    });
  }

  function callNativeBridge(action, payload) {
    var notify = getNativeNotifier();
    if (!notify) return Promise.resolve(null);
    var id = "msg-" + nativeBridge.nextId;
    nativeBridge.nextId += 1;
    return new Promise(function (resolve, reject) {
      nativeBridge.pending[id] = { resolve: resolve, reject: reject };
      try {
        notify(JSON.stringify({
          id: id,
          action: action,
          payload: payload || {},
        }));
      } catch (error) {
        delete nativeBridge.pending[id];
        reject(error);
      }
    });
  }

  function receiveNativeBridgeMessage(message) {
    var data = typeof message === "string" ? JSON.parse(message) : message;
    var pending = data && nativeBridge.pending[data.id];
    if (!pending) return;
    delete nativeBridge.pending[data.id];
    if (data.ok) {
      pending.resolve(data.payload || null);
    } else {
      pending.reject(new Error(data.error || "Native command failed"));
    }
  }

  function clearNativeCurrentFile() {
    state.nativeFileBound = false;
    state.nativeFileToken = "";
    state.reloadFileToken = "";
    if (!hasNativeBridge()) return;
    callNativeBridge("clearCurrentFile").catch(function () {
      setSaveStatus("fileBindingClearFailed");
    });
  }

  function clearNativeRecentDocuments() {
    if (!hasNativeBridge()) return;
    callNativeBridge("clearRecentMarkdown").catch(function () {
      setSaveStatus("recentTokensClearFailed");
    });
  }

  function beginDocumentReplacement() {
    flushEditorInput();
    state.documentEpoch += 1;
    window.clearTimeout(state.historyTimer);
    window.clearTimeout(state.saveTimer);
    state.history = [];
    state.historyIndex = -1;
    state.historyPending = false;
    state.referenceEdits = {};
    state.visualSelectionRange = null;
    state.requiresFileSave = false;
    documentImageResources = Object.create(null);
    documentImageRequests = Object.create(null);
  }

  function adoptCurrentDocument() {
    var key = String(state.documentEpoch);
    if (visualEditorCore) visualEditorCore.adopt(key);
    if (sourceEditorCore) sourceEditorCore.adopt(key);
  }

  function createNewDocument() {
    if (multiWindow) return openDocumentWindow({});
    return confirmDiscardChanges().then(function (ok) {
      if (!ok) return false;
      beginDocumentReplacement();
      input.value = "";
      docTitle.value = "Untitled";
      state.currentFileName = "";
      state.newDocumentExtension = (state.settings && state.settings.defaultExt) || ".md";
      clearNativeCurrentFile();
      updateAll();
      markDocumentPersisted("");
      adoptCurrentDocument();
      flushHistory("new-document");
      (state.mode === "write" ? preview : input).focus();
      return true;
    });
  }

  function resetWorkspace(options) {
    options = options || {};
    var perform = function () {
      beginDocumentReplacement();
      window.clearTimeout(state.saveTimer);
      window.clearTimeout(state.historyTimer);
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch (error) {
        // The in-memory reset still succeeds when browser storage is blocked.
      }
    input.value = DEFAULT_MARKDOWN;
    docTitle.value = DEFAULT_TITLE;
    searchInput.value = "";
    replaceInput.value = "";
    state.theme = "github";
    state.uiStyle = "typora";
    state.mode = "write";
    state.focus = false;
    state.activeSidePanel = "outline";
    state.settings = normalizeSettings();
    state.currentFileName = "";
    state.lastPersistedSignature = documentSignature();
    state.recentDocuments = [];
    state.storageDiagnostic = storageDiagnostic("empty", "Workspace reset cleared local autosave");
    state.referenceEdits = {};
    state.matches = [];
    state.matchIndex = -1;
    state.history = [];
    state.historyIndex = -1;
    state.historyPending = false;
    state.skipNextImportConfirm = false;
    state.skipNextBackupConfirm = false;
    state.visualSelectionRange = null;
    clearNativeCurrentFile();
    clearNativeRecentDocuments();
    closeCommandPalette();
    closeSettings();
    closeAbout();
    closeMenusExcept();
    applyShellState();
    applyUiLanguage();
    updateSettingsControls();
    updateAll();
    adoptCurrentDocument();
    pushHistory("workspace-reset", true);
    updateDirtyState();
    setSaveStatus("workspaceReset");
    input.setSelectionRange(0, 0);
    (state.mode === "write" ? preview : input).focus();
    return true;
    };
    if (options.skipConfirm) return perform();
    return confirmDialog(uiDialogText("resetWorkspacePrompt"), uiDialogText("reset"), uiDialogText("titleResetWorkspace")).then(function (ok) {
      return ok ? perform() : false;
    });
  }

  function applyImportedMarkdown(text, name, options) {
    if (state.settings && state.settings.autosaveSwitch !== false &&
      state.settings.autosave !== false && state.dirty && state.currentFileName) {
      try { saveNow(); } catch (error) { /* keep switching */ }
    }
    options = options || {};
    var persistedBeforeConfirmation = state.lastPersistedSignature;
    var apply = function () {
      beginDocumentReplacement();
      state.currentFileName = name || "";
      input.value = String(text || "").replace(/\r\n?/g, "\n");
      if (name) docTitle.value = name.replace(/\.(md|markdown|txt)$/i, "");
      updateAll();
      markDocumentPersisted(name || "", options.token || "");
      if (windowMatch && !options.token) {
        // Shared and dropped text has no writable StorageFile behind it.
        if (/[?&]importDraft=1(?:&|$)/.test(window.location.search)) state.currentFileName = "";
        state.requiresFileSave = true;
        saveNow();
      }
      hydrateDocumentImages().catch(function (error) { setSaveStatus("localImagesUnavailable", error.message); });
      adoptCurrentDocument();
      flushHistory("import");
      return true;
    };
    var confirmation = options.skipConfirm ? Promise.resolve(true) : confirmDiscardChanges();
    function acknowledge(ok) {
      if (!hasNativeBridge()) return ok;
      return callNativeBridge(options.requestId ? "completeDocumentOpen" : "bindMarkdownFile", {
        requestId: options.requestId || "", accepted: ok, token: options.token || ""
      }).then(function () { return ok; });
    }
    return confirmation.then(function (ok) {
      if (!ok) return acknowledge(false);
      // Read the offered file after the confirmation and any queued saves.
      // A picker result or file activation can arrive after a write to that file.
      var refresh = options.token && hasNativeBridge() &&
        (options.requestId || persistedBeforeConfirmation !== state.lastPersistedSignature);
      var epoch = state.documentEpoch;
      var signature = documentSignature();
      var saves = state.saveQueue;
      function documentChanged() {
        flushEditorInput();
        return epoch !== state.documentEpoch || signature !== documentSignature() || saves !== state.saveQueue;
      }
      var request = refresh ? saves.then(function () {
        if (documentChanged()) return null;
        return callNativeBridge(options.requestId ? "readDocumentOpen" : "openRecentMarkdown", {
          requestId: options.requestId || "", token: options.token
        });
      }) : Promise.resolve(null);
      return request.then(function (result) {
        if (documentChanged()) return acknowledge(false);
        if (refresh) {
          if (!result || result.canceled || typeof result.markdown !== "string") return acknowledge(false);
          text = result.markdown;
        }
        apply();
        return acknowledge(true);
      }, function (error) {
        setSaveStatus("importFailed", error.message);
        return acknowledge(false);
      });
    });
  }

  function handleImportClick() {
      if (!hasNativeBridge()) {
        fileInput.click();
        return Promise.resolve(false);
      }
      return callNativeBridge("openMarkdown").then(function (result) {
        if (!result || result.canceled || result.openedInWindow) return;
        return applyImportedMarkdown(result.markdown || "", result.fileName || "", {
          token: result.token || "", requestId: result.requestId || ""
        });
      }).catch(function (error) {
        setSaveStatus("importFailed", error.message);
      });
  }

  function handleSaveClick() {
    return persistDocument(false);
  }

  function persistDocument(saveAs) {
    saveNow();
    var snapshot = { epoch: state.documentEpoch, title: docTitle.value, markdown: markdownForSave(), token: state.nativeFileToken };
    snapshot.originalMarkdown = snapshot.markdown;
    snapshot.imageResources = documentImageResources;
    if (!hasNativeBridge()) {
      return preparePortableMarkdown(snapshot.markdown).then(function (portable) {
        if (snapshot.epoch !== state.documentEpoch) return false;
        download(snapshot.title || "document", "md", portable, "text/markdown");
        setSaveStatus("downloadStarted");
        return false;
      }).catch(function (error) { setSaveStatus("downloadFailed", error.message); return false; });
    }
    var operation = state.saveQueue.then(function () {
      if (snapshot.epoch !== state.documentEpoch) return false;
      var targetToken = state.nativeFileToken || snapshot.token;
      var firstSave = !targetToken;
      var needsImageCopy = firstSave || saveAs || (snapshot.token && targetToken !== snapshot.token);
      // The first save establishes the base for manually entered relative links.
      // Relocating a bound document must carry its images from the old base.
      var prepared = needsImageCopy
        ? preparePortableMarkdown(snapshot.markdown, snapshot.token, snapshot.imageResources, firstSave)
        : Promise.resolve(snapshot.markdown);
      return prepared.then(function (portable) {
        if (snapshot.epoch !== state.documentEpoch) return null;
        snapshot.markdown = portable;
        return callNativeBridge(saveAs || !targetToken ? "saveMarkdownAs" : "saveMarkdown", {
        title: snapshot.title || "document", markdown: snapshot.markdown, token: targetToken,
        ext: (state.settings && state.settings.defaultExt) || ".md",
        });
      }).then(function (result) {
        if (snapshot.epoch !== state.documentEpoch) return false;
        if (!result || result.canceled) return false;
        if (result.complete !== true) {
          setSaveStatus("saveIncomplete", result.status || "");
          return false;
        }
        // A picker can finish before the visual input debounce. Compare the
        // acknowledged snapshot with every edit already visible on screen.
        flushEditorInput();
        if (snapshot.markdown !== snapshot.originalMarkdown) {
          if (markdownForSave() !== snapshot.originalMarkdown && markdownForSave() !== snapshot.markdown) {
            addRecentDocument(result.fileName || "document", result.token || "");
            setSaveStatus("savedCopyWithLaterEdits");
            return false;
          }
          input.value = snapshot.markdown.replace(/\r\n?/g, "\n");
          documentImageResources = Object.create(null);
          documentImageRequests = Object.create(null);
          // The portable document has a new resource base. Undo records from
          // its old folder cannot be replayed against the newly bound file.
          window.clearTimeout(state.historyTimer);
          state.history = [];
          state.historyIndex = -1;
          state.historyPending = false;
          state.visualSelectionRange = null;
          updateAll();
          flushHistory("portable-save-as");
        }
        markDocumentPersisted(result.fileName || state.currentFileName, result.token || targetToken, snapshot);
        return callNativeBridge("bindMarkdownFile", { accepted: true, token: state.nativeFileToken }).then(function () {
          if (snapshot.epoch !== state.documentEpoch) return false;
          setSaveStatus(state.dirty ? "savedSnapshotWithLaterEdits" : snapshot.markdown !== snapshot.originalMarkdown ? "savedPortableCopy" : "savedFile");
          if (firstSave) {
            var savedToken = state.nativeFileToken;
            hydrateDocumentImages().catch(function (error) {
              if (snapshot.epoch === state.documentEpoch && savedToken === state.nativeFileToken) {
                setSaveStatus("localImagesUnavailable", error.message);
              }
            });
          }
          return true;
        });
      });
    }).catch(function (error) {
      if (snapshot.epoch === state.documentEpoch) setSaveStatus("saveFailed", error.message);
      return false;
    });
    state.saveQueue = operation.then(function () {});
    return operation;
  }

  function debugRunFileSelfTest() {
    if (!nativeBridge.debugFileSelfTest || !hasNativeBridge()) return Promise.resolve(null);
    var epoch = state.documentEpoch;
    var signature = documentSignature();
    return callNativeBridge("debugRunFileSelfTest", {
      title: docTitle.value || "document",
      markdown: input.value,
    }).then(function (result) {
      if (!result || result.canceled) return result;
      if (result.markdown && !result.applied && epoch === state.documentEpoch && signature === documentSignature()) {
        beginDocumentReplacement();
        input.value = String(result.markdown).replace(/\r\n?/g, "\n");
        if (result.fileName) docTitle.value = result.fileName.replace(/\.(md|markdown|txt)$/i, "");
        updateAll();
        markDocumentPersisted(result.fileName || state.currentFileName, result.token || "");
        adoptCurrentDocument();
        flushHistory("uwp-self-test");
      }
      setSaveStatus(result.ok ? "selfTestPassed" : "selfTestFailed");
      return result;
    }).catch(function (error) {
      setSaveStatus("selfTestFailed", error.message);
      throw error;
    });
  }

  function handleDebugShortcut(event) {
    if (!event.ctrlKey || !event.altKey || !event.shiftKey || String(event.key || "").toLowerCase() !== "t") {
      return;
    }
    if (!nativeBridge.debugFileSelfTest || !hasNativeBridge()) return;
    if (!(state.settings && state.settings.debugMode)) {
      setSaveStatus("debugDisabledHint");
      return;
    }
    event.preventDefault();
    debugRunFileSelfTest();
  }

  function markdownForSave() {
    if (state.settings && state.settings.crlf) return input.value.replace(/\n/g, "\r\n");
    return input.value;
  }

  function saveNow() {
    flushEditorInput();
    window.clearTimeout(state.saveTimer);
    state.saveTimer = null;
    try {
      if (multiWindow) saveWindowPreferences();
      updateDirtyState();
      // Keep only unsaved drafts for secondary windows.
      if (windowMatch && !state.dirty) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, JSON.stringify({
        markdown: markdownForSave(),
        title: docTitle.value,
        theme: state.theme,
        uiStyle: state.uiStyle,
        typewriter: Boolean(state.settings && state.settings.typewriter),
        mode: state.mode,
        focus: state.focus,
        settings: state.settings,
        settingsVersion: 2,
        fileName: state.currentFileName,
        reloadFileToken: state.reloadFileToken,
        lastPersistedSignature: compactPersistedSignature(state.lastPersistedSignature, documentSignature()),
        requiresFileSave: state.requiresFileSave,
        recentDocuments: state.recentDocuments,
        imageResources: documentImageResources,
      }));
      if (!state.storageDiagnostic || /^(empty|loaded|ready|unavailable|save-error)$/.test(state.storageDiagnostic.status)) {
        state.storageDiagnostic = storageDiagnostic("ready", "Autosave ready");
      }
      setSaveStatus(state.dirty ? "draftSaved" : "draftCurrent");
      return true;
    } catch (error) {
      state.storageDiagnostic = storageDiagnostic("save-error", "Autosave write failed");
      setSaveStatus("storageUnavailable");
      return false;
    }
  }

  function saveForSuspension() {
    window.clearTimeout(state.saveTimer);
    var saved = saveNow();
    return JSON.stringify({
      saved: saved,
      dirty: state.dirty,
      title: docTitle.value || "",
    });
  }

  function scheduleSave() {
    updateDirtyState();
    window.clearTimeout(state.saveTimer);
    state.saveTimer = null;
    setSaveStatus(state.dirty ? "unsaved" : "noUnsaved");
    if (state.settings && state.settings.autosave === false) return;
    state.saveTimer = window.setTimeout(saveNow, AUTO_SAVE_DELAY);
  }

  function parseMarkdown(markdown) {
    var normalized = markdown.replace(/\r\n?/g, "\n");
    var lines = normalized.split("\n");
    var html = [];
    var outline = [];
    var blocks = [];
    var definitions;
    var references;
    var referenceDefinitions;
    var footnotes;
    var footnoteDefinitions = {};
    var frontmatter = null;
    var slugCounts = Object.create(null);
    var renderContext = createMarkdownRenderContext();
    normalized.replace(/\[\^([^\]]+)\]/g, function (_, id) {
      renderContext.reservedFootnoteIds[id] = true;
      return _;
    });
    var i = 0;
    var sourceOffsets = [0];
    for (var sourceLine = 0; sourceLine < lines.length; sourceLine++) sourceOffsets.push(sourceOffsets[sourceLine] + lines[sourceLine].length + 1);
    function addBlock(type, text, lineNumber, rendered, endLine) {
      var end = endLine === undefined ? Math.max(i, lineNumber + 1) : endLine;
      while (end > lineNumber + 1 && !lines[end - 1].trim()) end--;
      html.push(withSourceLine(rendered, lineNumber, type));
      blocks.push({ type: type, text: text, line: lineNumber, sourceStart: sourceOffsets[lineNumber], sourceEnd: Math.min(normalized.length, sourceOffsets[end] - 1), rendered: rendered });
    }

    if (/^(---|\+\+\+)\s*$/.test(lines[0] || "")) {
      var delimiter = lines[0].trim();
      var end = 1;
      while (end < lines.length && lines[end].trim() !== delimiter) end += 1;
      if (end < lines.length) {
        var raw = lines.slice(1, end).join("\n");
        frontmatter = parseFrontmatter(raw, delimiter === "---" ? "yaml" : "toml", delimiter);
        addBlock("frontmatter", "Frontmatter", 0, renderFrontmatter(frontmatter), end + 1);
        i = end + 1;
      }
    }

    definitions = collectMarkdownDefinitions(lines, i);
    references = definitions.references;
    referenceDefinitions = definitions.referenceDefinitions;
    footnotes = definitions.footnotes;
    footnoteDefinitions = definitions.footnoteDefinitions;

    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();
      var startLine = i;

      if (definitions.skipLines[i]) {
        i += 1;
        continue;
      }

      if (!trimmed) {
        i += 1;
        continue;
      }

      if (isMarkdownCommentStart(line)) {
        var commentLines = [line];
        i += 1;
        while (i < lines.length && !isMarkdownCommentEnd(commentLines[commentLines.length - 1])) {
          commentLines.push(lines[i]);
          i += 1;
        }
        addBlock("comment", "Comment", startLine, renderMarkdownComment(commentLines.join("\n")));
        continue;
      }

      var fence = parseMarkdownFenceStart(line);
      if (fence) {
        var code = [];
        var fenceInfo = normalizeMarkdownFenceInfo(fence.info || "", fence.marker);
        var lang = getMarkdownFenceLanguage(fenceInfo);
        i += 1;
        while (i < lines.length && !isMarkdownFenceClose(lines[i], fence.marker)) {
          code.push(fence.indent ? lines[i].replace(new RegExp("^ {0," + fence.indent + "}"), "") : lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        if (lang && /^math$/i.test(lang) && state.settings && state.settings.codeBlockMath !== false) {
          addBlock("math", "Math", startLine, renderMathBlock(code.join("\n")));
          continue;
        }
        if (diagramsEnabled() && /^(mermaid|plantuml|vega|vega-lite)$/i.test(lang)) {
          addBlock("diagram", lang || "diagram", startLine, renderDiagram(lang, code.join("\n"), fenceInfo, fence.marker));
        } else {
          addBlock("code", lang || "code", startLine, renderCodeBlock(code.join("\n"), lang, "", fenceInfo, fence.marker));
        }
        continue;
      }

      if (isIndentedCodeLine(line)) {
        var indentedCode = [];
        while (i < lines.length && (isIndentedCodeLine(lines[i]) || (lines[i] || "").trim() === "")) {
          indentedCode.push((lines[i] || "").trim() === "" ? "" : stripIndentedCodePrefix(lines[i]));
          i += 1;
        }
        while (indentedCode.length && indentedCode[indentedCode.length - 1] === "") indentedCode.pop();
        addBlock("code", "Indented code", startLine, renderCodeBlock(indentedCode.join("\n"), "", "indented"));
        continue;
      }

      var dollarMath = collectDollarMathBlock(lines, i);
      if (dollarMath) {
        i = dollarMath.next;
        addBlock("math", "Math", startLine, renderMathBlock(dollarMath.code));
        continue;
      }

      // LaTeX-style display math (Typora renders it): a line that is exactly
      // "\[" opens a display block closed by "\]", preserving the author's
      // delimiter choice instead of forcing $$ rewriting.
      if (trimmed === "\\[") {
        var bracketMath = [];
        i += 1;
        while (i < lines.length && lines[i].trim() !== "\\]") {
          bracketMath.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        addBlock("math", "Math", startLine, renderMathBlock(bracketMath.join("\n"), "bracket", "multi"));
        continue;
      }
      if (/^\\\[.+\]$/.test(trimmed)) {
        addBlock("math", "Math", startLine, renderMathBlock(trimmed.slice(2, -2), "bracket", "single"));
        i += 1;
        continue;
      }

      if (isMarkdownHtmlBlockStart(line)) {
        var htmlBlock = [line];
        var htmlTag = getMarkdownHtmlBlockTag(line);
        i += 1;
        while (i < lines.length && lines[i].trim() && !isSingleLineMarkdownHtmlBlock(htmlBlock[htmlBlock.length - 1], htmlTag)) {
          htmlBlock.push(lines[i]);
          if (isMarkdownHtmlBlockClosingLine(lines[i], htmlTag)) {
            i += 1;
            break;
          }
          i += 1;
        }
        addBlock("html", "HTML block", startLine, renderMarkdownHtmlBlock(htmlBlock.join("\n")));
        continue;
      }

      var thematicBreak = parseMarkdownThematicBreak(line);
      if (thematicBreak) {
        addBlock("rule", "Horizontal rule", startLine, renderMarkdownThematicBreak(thematicBreak.raw));
        i += 1;
        continue;
      }

      var heading = parseMarkdownAtxHeading(line);
      if (heading) {
        var level = heading.level;
        var text = stripMarkdown(heading.text);
        var slug = createUniqueSlug(text, slugCounts);
        var headingAttrs = heading.closing ? " data-md-heading-closing=\"true\" data-md-heading-raw=\"" + encodeDataAttr(heading.text) + "\"" : "";
        addBlock("heading", text, startLine, "<h" + level + " id=\"" + slug + "\"" + headingAttrs + ">" + renderInline(heading.text, references, footnotes, renderContext) + "</h" + level + ">");
        outline.push({ level: level, text: text, slug: slug, line: startLine });
        i += 1;
        continue;
      }

      if ((state.settings && state.settings.gfmAlerts !== false) && /^>\s*\[![A-Za-z0-9_-]+\]/.test(line)) {
        var callout = [];
        while (i < lines.length && /^>/.test(lines[i])) {
          callout.push(lines[i].replace(/^>\s?/, ""));
          i += 1;
        }
        addBlock("callout", callout[0] || "Callout", startLine, renderCallout(callout, references, footnotes, renderContext));
        continue;
      }

      if (/^>/.test(line)) {
        var quote = [];
        while (i < lines.length && /^>/.test(lines[i])) {
          quote.push(lines[i].replace(/^>\s?/, ""));
          i += 1;
        }
        addBlock("quote", stripMarkdown(quote[0] || "Quote"), startLine, "<blockquote>" + renderQuoteBlocks(quote, references, footnotes, {}, renderContext) + "</blockquote>");
        continue;
      }

      if (isTableStart(lines, i)) {
        var tableLines = [lines[i], lines[i + 1]];
        i += 2;
        while (i < lines.length && /\|/.test(lines[i]) && lines[i].trim()) {
          tableLines.push(lines[i]);
          i += 1;
        }
        addBlock("table", "Table", startLine, renderTable(tableLines, references, footnotes, renderContext));
        continue;
      }

      if (isMarkdownListLine(line)) {
        var listBlock = collectMarkdownListBlock(lines, i);
        i = listBlock.end;
        addBlock("list", stripMarkdown(listBlock.lines[0] || "List"), startLine, renderList(listBlock.lines, references, footnotes, renderContext));
        continue;
      }

      // Every recognized block has already consumed its opener. The remaining
      // line starts a paragraph; only subsequent lines can interrupt it.
      var paragraph = [line];
      i += 1;
      while (i < lines.length && lines[i].trim() && !definitions.skipLines[i] && !getSetextHeadingLevel(lines[i]) && !isBlockStarter(lines, i)) {
        paragraph.push(lines[i]);
        i += 1;
      }
      var setextLevel = getSetextHeadingLevel(lines[i]);
      if (paragraph.length && setextLevel) {
        var setextText = paragraph.join(" ").trim();
        var setextPlain = stripMarkdown(setextText);
        var setextSlug = createUniqueSlug(setextPlain, slugCounts);
        addBlock("heading", setextPlain, startLine, "<h" + setextLevel + " id=\"" + setextSlug +
          "\" data-md-heading-style=\"setext\">" + renderInline(setextText, references, footnotes, renderContext) + "</h" + setextLevel + ">", i + 1);
        outline.push({ level: setextLevel, text: setextPlain, slug: setextSlug, line: startLine });
        i += 1;
        continue;
      }
      addBlock("paragraph", stripMarkdown(paragraph.join(" ")), startLine, renderParagraph(paragraph, references, footnotes, renderContext));
    }

    if (Object.keys(footnotes).length || renderContext.inlineFootnotes.length) {
      html.push(renderFootnotes(footnotes, references, footnoteDefinitions, renderContext));
      Object.keys(footnotes).forEach(function (id) {
        var definition = footnoteDefinitions[id];
        if (!definition || typeof definition.start !== "number") return;
        blocks.push({ type: "footnote", text: "[^" + id + "]", line: definition.start });
      });
    }

    return {
      html: html.join("\n"),
      outline: outline,
      blocks: blocks,
      references: references,
      referenceDefinitions: referenceDefinitions,
      footnotes: footnotes,
      footnoteDefinitions: footnoteDefinitions,
      frontmatter: frontmatter,
    };
  }

  function collectMarkdownDefinitions(lines, start) {
    var references = {};
    var referenceDefinitions = [];
    var footnotes = {};
    var footnoteDefinitions = {};
    var skipLines = {};
    var index = start || 0;
    var fence = "";
    while (index < lines.length) {
      var line = lines[index];
      var fenceStart = parseMarkdownFenceStart(line);
      if (fence) {
        if (isMarkdownFenceClose(line, fence)) fence = "";
        index += 1;
        continue;
      }
      if (fenceStart) {
        fence = fenceStart.marker;
        index += 1;
        continue;
      }
      if (isMarkdownCommentStart(line)) {
        index += 1;
        while (index < lines.length && !isMarkdownCommentEnd(lines[index - 1])) {
          index += 1;
        }
        continue;
      }

      var foot = line.match(/^\[\^([^\]]+)]:\s*(.*)$/);
      if (foot) {
        var rawLines = [line];
        var bodyLines = [foot[2]];
        var next = index + 1;
        skipLines[index] = true;
        while (next < lines.length) {
          var nextLine = lines[next];
          if (!nextLine.trim()) {
            rawLines.push(nextLine);
            bodyLines.push("");
            skipLines[next] = true;
            next += 1;
            continue;
          }
          if (/^(?: {2,}|\t)/.test(nextLine)) {
            rawLines.push(nextLine);
            bodyLines.push(nextLine.replace(/^(?: {2,4}|\t)/, ""));
            skipLines[next] = true;
            next += 1;
            continue;
          }
          break;
        }
        footnotes[foot[1]] = normalizeDefinitionBody(bodyLines.join("\n"));
        footnoteDefinitions[foot[1]] = {
          id: foot[1],
          raw: rawLines.join("\n").replace(/\n+$/, ""),
          text: footnotes[foot[1]],
          start: index,
          end: next - 1,
        };
        index = next;
        continue;
      }

      var ref = parseMarkdownReferenceDefinition(line);
      if (ref) {
        var refRawLines = [line];
        var refEnd = index;
        if (!ref.title && index + 1 < lines.length) {
          var continuationTitle = parseMarkdownReferenceTitleLine(lines[index + 1]);
          if (continuationTitle !== null) {
            ref.title = continuationTitle;
            refRawLines.push(lines[index + 1]);
            refEnd = index + 1;
          }
        }
        var definition = {
          id: ref.id,
          key: ref.key,
          href: ref.href,
          title: ref.title || "",
          raw: refRawLines.join("\n"),
          start: index,
          end: refEnd,
        };
        references[definition.key] = { href: definition.href, title: definition.title, id: definition.id };
        referenceDefinitions.push(definition);
        for (var skip = index; skip <= refEnd; skip += 1) skipLines[skip] = true;
        index = refEnd + 1;
        continue;
      }
      index += 1;
    }
    return {
      references: references,
      referenceDefinitions: referenceDefinitions,
      footnotes: footnotes,
      footnoteDefinitions: footnoteDefinitions,
      skipLines: skipLines,
    };
  }

  function normalizeDefinitionBody(value) {
    return String(value || "").replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/^\n+|\n+$/g, "");
  }

  function getFrontmatterDisplayRows(frontmatter) {
    var keys = Object.keys(frontmatter.entries);
    if (!keys.length) return [frontmatter.lang + ": " + frontmatter.raw];
    return keys.map(function (key) {
      return key + ": " + frontmatter.entries[key];
    });
  }

  function parseFrontmatter(raw, lang, fence) {
    var entries = {};
    raw.split("\n").forEach(function (line) {
      var match = line.match(/^\s*([A-Za-z0-9_.-]+)\s*[:=]\s*(.*?)\s*$/);
      if (match) entries[match[1]] = match[2].replace(/^["']|["']$/g, "");
    });
    return { lang: lang, fence: fence || "---", raw: raw, entries: entries };
  }

  function renderFrontmatter(frontmatter) {
    var keys = Object.keys(frontmatter.entries);
    var attrs = " data-md-raw=\"" + encodeDataAttr(frontmatter.raw) +
      "\" data-md-fence=\"" + escapeAttr(frontmatter.fence || "---") +
      "\" data-md-signature=\"" + encodeDataAttr(getFrontmatterDisplayRows(frontmatter).join("\n")) +
      "\" contenteditable=\"false\"";
    if (!keys.length) {
      return "<section class=\"md-frontmatter\"" + attrs + "><div class=\"frontmatter-row\"><span class=\"frontmatter-key\">" +
        escapeHtml(frontmatter.lang) + "</span><span>" + escapeHtml(frontmatter.raw) + "</span></div></section>";
    }
    return "<section class=\"md-frontmatter\"" + attrs + ">" + keys.map(function (key) {
      return "<div class=\"frontmatter-row\"><span class=\"frontmatter-key\">" + escapeHtml(key) +
        "</span><span>" + escapeHtml(frontmatter.entries[key]) + "</span></div>";
    }).join("") + "</section>";
  }

  function renderCodeBlock(code, lang, style, info, fenceMarker) {
    var highlights = parseMarkdownCodeLineHighlights(info || "");
    var rows = code.split("\n").map(function (line, index) {
      var lineNumber = index + 1;
      return "<span class=\"code-row" + (highlights[lineNumber] ? " is-highlighted" : "") +
        "\"><span class=\"code-line-no\" contenteditable=\"false\" aria-hidden=\"true\">" + lineNumber +
        "</span><span class=\"code-line\">" + (line ? escapeHtml(line) : "<br data-editor-linebox=\"true\">") + "</span></span>";
    }).join("");
    var attrs = " data-lang=\"" + escapeAttr(lang) + "\"";
    if (info && !style) attrs += " data-md-code-info=\"" + encodeDataAttr(info) + "\"";
    if (fenceMarker && !style) attrs += " data-md-code-fence=\"" + encodeDataAttr(fenceMarker) +
      "\" data-md-code-info-source=\"" + encodeDataAttr(info || "") + "\"";
    var highlight = formatMarkdownCodeLineHighlights(highlights);
    if (highlight && !style) attrs += " data-md-code-highlight=\"" + escapeAttr(highlight) + "\"";
    if (style) attrs += " data-md-code-style=\"" + escapeAttr(style) + "\"";
    return "<pre" + attrs + "><code>" + rows + "</code></pre>";
  }

  function renderDiagram(lang, code, info, fenceMarker) {
    var attrs = info ? " data-md-diagram-info=\"" + encodeDataAttr(info) + "\"" : "";
    if (fenceMarker) attrs += " data-md-diagram-fence=\"" + encodeDataAttr(fenceMarker) +
      "\" data-md-diagram-info-source=\"" + encodeDataAttr(info || "") + "\"";
    return "<section class=\"md-diagram\"" + attrs + "><div class=\"diagram-title\">" + escapeHtml(lang || "diagram") +
      "</div><pre><code>" + escapeHtml(code) + "</code></pre></section>";
  }

  function collectDollarMathBlock(lines, start) {
    var opening = String(lines[start] || "").trim();
    if (opening.slice(0, 2) !== "$$") return null;
    var body = [];
    for (var index = start; index < lines.length; index += 1) {
      var line = index === start ? opening.slice(2) : lines[index];
      var end = line.replace(/\s+$/, "");
      if (end.slice(-2) === "$$" && !isEscapedMarkdownPosition(end, end.length - 2)) {
        if (end.length > 2) body.push(end.slice(0, -2));
        return { code: body.join("\n"), next: index + 1 };
      }
      if (index !== start || line) body.push(line);
    }
    // Keep the existing standalone unclosed block behavior. A content-bearing
    // opener without a closing delimiter remains ordinary paragraph source.
    return opening === "$$" ? { code: body.join("\n"), next: lines.length } : null;
  }

  function renderMathBlock(code, syntax, openStyle) {
    var attrs = "";
    if (syntax === "bracket") {
      attrs = " data-md-math-syntax=\"bracket\"" + (openStyle === "single" ? " data-md-math-open=\"single\"" : "");
    }
    return "<section class=\"md-math\"" + attrs + "><div class=\"math-title\">Math</div><pre><code>" + escapeHtml(code) +
      "</code></pre></section>";
  }

  function renderMarkdownComment(raw) {
    return "<section class=\"md-comment\" data-md-comment=\"" + encodeDataAttr(raw) +
      "\" contenteditable=\"false\" hidden></section>";
  }

  function renderMarkdownThematicBreak(raw) {
    return "<hr data-md-rule=\"" + encodeDataAttr(raw || "---") + "\">";
  }

  function renderMarkdownHtmlBlock(raw) {
    return "<section class=\"md-html-block\" data-md-raw-html=\"" + encodeDataAttr(raw) +
      "\" contenteditable=\"false\"><div class=\"html-title\">HTML</div><pre><code>" +
      escapeHtml(raw) + "</code></pre></section>";
  }

  function createMarkdownRenderContext() {
    return {
      footnoteRefCounts: Object.create(null),
      footnoteBackrefs: Object.create(null),
      reservedFootnoteIds: Object.create(null),
      inlineFootnotes: [],
    };
  }

  function renderCallout(lines, references, footnotes, renderContext) {
    var bodyLines = lines.slice();
    var first = bodyLines.shift() || "[!NOTE]";
    var header = parseMarkdownCalloutHeader(first);
    var kind = header.kind;
    var title = normalizeCalloutTitle(header.title, kind);
    var fold = normalizeCalloutFold(header.fold);
    var tone = getCalloutTone(kind);
    var classes = "md-callout" + (tone ? " " + tone : "") + (fold ? " is-foldable" : "") + (fold === "-" ? " is-collapsed" : "");
    var attrs = " data-md-callout-kind=\"" + escapeAttr(kind) + "\" data-md-callout-title=\"" + escapeAttr(title) + "\"";
    if (fold) attrs += " data-md-callout-fold=\"" + escapeAttr(fold) + "\" aria-expanded=\"" + (fold === "-" ? "false" : "true") + "\"";
    var foldHtml = fold ? "<span class=\"callout-fold\" aria-hidden=\"true\">" + escapeHtml(fold) + "</span>" : "";
    return "<section class=\"" + classes + "\"" + attrs + "><div class=\"callout-title\">" + foldHtml +
      "<span class=\"callout-title-text\">" + escapeHtml(title) + "</span></div><div class=\"callout-body\">" +
      renderCalloutBody(bodyLines, references, footnotes, renderContext) + "</div></section>";
  }

  function getCalloutTone(kind) {
    var value = String(kind || "").toUpperCase();
    if (/^(NOTE)$/.test(value)) return "note";
    if (/^(IMPORTANT)$/.test(value)) return "important";
    if (/^(INFO|TODO|ABSTRACT|SUMMARY|TLDR)$/.test(value)) return "info";
    if (/^(TIP|HINT|SUCCESS|CHECK|DONE)$/.test(value)) return "tip";
    if (/^(QUESTION|HELP|FAQ)$/.test(value)) return "question";
    if (/^(WARN|WARNING|CAUTION|ATTENTION)$/.test(value)) return "warn";
    if (/^(DANGER|ERROR|FAIL|FAILURE|MISSING|BUG)$/.test(value)) return "danger";
    if (/^(EXAMPLE)$/.test(value)) return "example";
    if (/^(QUOTE|CITE)$/.test(value)) return "quote";
    return "";
  }

  function renderCalloutBody(lines, references, footnotes, renderContext) {
    return renderQuoteBlocks(lines, references, footnotes, { preserveSoftBreaks: true }, renderContext);
  }


  function renderCalloutParagraph(lines, references, footnotes, renderContext) {
    return "<p>" + (lines || []).map(function (line) {
      return renderInline(line, references, footnotes, renderContext);
    }).join("<br>") + "</p>";
  }

  function renderQuoteBlocks(lines, references, footnotes, options, renderContext) {
    options = options || {};
    var html = [];
    var i = 0;
    while (i < lines.length) {
      var line = lines[i] || "";
      if (!line.trim()) {
        i += 1;
        continue;
      }
      var fence = parseMarkdownFenceStart(line);
      if (fence) {
        var code = [];
        var fenceInfo = normalizeMarkdownFenceInfo(fence.info || "", fence.marker);
        var lang = getMarkdownFenceLanguage(fenceInfo);
        i += 1;
        while (i < lines.length && !isMarkdownFenceClose(lines[i], fence.marker)) {
          code.push(fence.indent ? lines[i].replace(new RegExp("^ {0," + fence.indent + "}"), "") : lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        if (lang && /^math$/i.test(lang) && state.settings && state.settings.codeBlockMath !== false) {
          html.push(renderMathBlock(code.join("\n")));
          continue;
        }
        if (diagramsEnabled() && /^(mermaid|plantuml|vega|vega-lite)$/i.test(lang)) {
          html.push(renderDiagram(lang, code.join("\n"), fenceInfo, fence.marker));
        } else {
          html.push(renderCodeBlock(code.join("\n"), lang, "", fenceInfo, fence.marker));
        }
        continue;
      }
      var dollarMath = collectDollarMathBlock(lines, i);
      if (dollarMath) {
        i = dollarMath.next;
        html.push(renderMathBlock(dollarMath.code));
        continue;
      }
      if (isIndentedCodeLine(line)) {
        var indentedCode = [];
        while (i < lines.length && (isIndentedCodeLine(lines[i]) || (lines[i] || "").trim() === "")) {
          indentedCode.push((lines[i] || "").trim() === "" ? "" : stripIndentedCodePrefix(lines[i]));
          i += 1;
        }
        while (indentedCode.length && indentedCode[indentedCode.length - 1] === "") indentedCode.pop();
        html.push(renderCodeBlock(indentedCode.join("\n"), "", "indented"));
        continue;
      }
      var heading = parseMarkdownAtxHeading(line);
      if (heading) {
        html.push("<h" + heading.level + ">" + renderInline(heading.text, references, footnotes, renderContext) + "</h" + heading.level + ">");
        i += 1;
        continue;
      }
      var thematicBreak = parseMarkdownThematicBreak(line);
      if (thematicBreak) {
        html.push(renderMarkdownThematicBreak(thematicBreak.raw));
        i += 1;
        continue;
      }
      if ((state.settings && state.settings.gfmAlerts !== false) && /^>\s*\[![A-Za-z0-9_-]+\]/.test(line)) {
        var nestedCallout = [];
        while (i < lines.length && /^>/.test(lines[i])) {
          nestedCallout.push(lines[i].replace(/^>\s?/, ""));
          i += 1;
        }
        html.push(renderCallout(nestedCallout, references, footnotes, renderContext));
        continue;
      }
      if (/^>/.test(line)) {
        var nestedQuote = [];
        while (i < lines.length && /^>/.test(lines[i])) {
          nestedQuote.push(lines[i].replace(/^>\s?/, ""));
          i += 1;
        }
        html.push("<blockquote>" + renderQuoteBlocks(nestedQuote, references, footnotes, options, renderContext) + "</blockquote>");
        continue;
      }
      if (isTableStart(lines, i)) {
        var tableLines = [lines[i], lines[i + 1]];
        i += 2;
        while (i < lines.length && /\|/.test(lines[i]) && lines[i].trim()) {
          tableLines.push(lines[i]);
          i += 1;
        }
        html.push(renderTable(tableLines, references, footnotes, renderContext));
        continue;
      }
      if (isMarkdownListLine(line)) {
        var listBlock = collectMarkdownListBlock(lines, i);
        i = listBlock.end;
        html.push(renderList(listBlock.lines, references, footnotes, renderContext));
        continue;
      }
      var paragraph = [];
      while (i < lines.length && lines[i].trim() && !(paragraph.length && getSetextHeadingLevel(lines[i])) && !isQuoteBlockStarter(lines, i)) {
        paragraph.push(lines[i]);
        i += 1;
      }
      var setextLevel = getSetextHeadingLevel(lines[i]);
      if (paragraph.length && setextLevel) {
        var setextText = paragraph.join(" ").trim();
        html.push("<h" + setextLevel + " data-md-heading-style=\"setext\">" + renderInline(setextText, references, footnotes, renderContext) + "</h" + setextLevel + ">");
        i += 1;
        continue;
      }
      if (paragraph.length) {
        html.push(options.preserveSoftBreaks ? renderCalloutParagraph(paragraph, references, footnotes, renderContext) : renderParagraph(paragraph, references, footnotes, renderContext));
      }
    }
    return html.join("");
  }

  function isQuoteBlockStarter(lines, index) {
    var line = lines[index] || "";
    return Boolean(parseMarkdownAtxHeading(line)) ||
      Boolean(parseMarkdownFenceStart(line)) ||
      Boolean(collectDollarMathBlock(lines, index)) ||
      isIndentedCodeLine(line) ||
      /^>/.test(line) ||
      isMarkdownListLine(line) ||
      Boolean(parseMarkdownThematicBreak(line)) ||
      isTableStart(lines, index);
  }

  function renderParagraph(lines, references, footnotes, renderContext) {
    var softBreaks = !(state.settings && state.settings.showBr === false);
    var source = (lines || []).map(maybeUnicodePunct).join("\n");
    return "<p>" + renderInline(source, references, footnotes, renderContext, softBreaks) + "</p>";
  }

  function getMarkdownHardBreakKind(line) {
    var text = String(line || "");
    if (/[ \t]{2,}$/.test(text)) return "spaces";
    if (/\\$/.test(text) && hasOddTrailingBackslashes(text)) return "backslash";
    return "";
  }

  function stripMarkdownHardBreak(line, kind) {
    var text = String(line || "");
    if (kind === "spaces") return text.replace(/[ \t]+$/, "");
    if (kind === "backslash") return text.slice(0, -1);
    return text;
  }

  function hasOddTrailingBackslashes(value) {
    var text = String(value || "");
    var count = 0;
    for (var index = text.length - 1; index >= 0 && text.charAt(index) === "\\"; index -= 1) {
      count += 1;
    }
    return count % 2 === 1;
  }

  function renderTable(lines, references, footnotes, renderContext) {
    var headers = splitTableRow(lines[0]);
    var aligns = splitTableRow(lines[1]).map(function (cell) {
      if (/^:-+:$/.test(cell)) return "center";
      if (/^-+:$/.test(cell)) return "right";
      return "left";
    });
    var body = lines.slice(2).map(splitTableRow);
    var headHtml = headers.map(function (cell, index) {
      var align = normalizeTableAlign(aligns[index]);
      return "<th data-md-align=\"" + align + "\" style=\"text-align:" + align + "\">" +
        renderInline(cell, references, footnotes, renderContext) + "</th>";
    }).join("");
    var bodyHtml = body.map(function (row) {
      return "<tr>" + headers.map(function (_, index) {
        var align = normalizeTableAlign(aligns[index]);
        return "<td data-md-align=\"" + align + "\" style=\"text-align:" + align + "\">" +
          renderInline(row[index] || "", references, footnotes, renderContext) + "</td>";
      }).join("") + "</tr>";
    }).join("");
    return "<div class=\"md-table-scroll\" tabindex=\"0\"><table><thead><tr>" + headHtml +
      "</tr></thead><tbody>" + bodyHtml + "</tbody></table></div>";
  }

  function renderList(lines, references, footnotes, renderContext) {
    var root = { indent: -1, children: [], blocks: [] };
    var stack = [{ indent: -1, item: root }];
    lines.forEach(function (line) {
      if (!String(line || "").trim()) {
        addMarkdownListBlankLine(stack);
        return;
      }
      var item = parseMarkdownListItem(line);
      if (!item) {
        addMarkdownListContinuation(line, stack);
        return;
      }
      while (stack.length > 1 && item.indent <= stack[stack.length - 1].indent) stack.pop();
      addMarkdownListChild(stack[stack.length - 1].item, item);
      stack.push({ indent: item.indent, item: item });
    });
    return "<div class=\"md-list-block\">" + renderListBlocks(root.blocks, references, footnotes, renderContext) + "</div>";
  }

  function parseMarkdownListItem(line) {
    var match = String(line || "").match(/^(\s*)([-+*]|\d+[.)])(?:\s+(.*))?$/);
    if (!match) return null;
    var marker = match ? match[2] : "-";
    var text = match ? (match[3] || "") : String(line || "");
    var task = text.match(/^\[([^\s[\]\\]| )\](?:\s+(.*))?$/);
    if (task) text = task[2] || "";
    return {
      indent: match ? Math.floor((match[1] || "").replace(/\t/g, "  ").length / 2) : 0,
      marker: marker,
      ordered: /^\d+[.)]$/.test(marker),
      task: task ? task[1] !== " " : false,
      taskMarker: task ? task[1] : " ",
      isTask: Boolean(task),
      text: text,
      children: [],
      blocks: [],
    };
  }

  function addMarkdownListChild(parent, item) {
    parent.children.push(item);
    parent.blocks.push({ type: "item", item: item });
  }

  function addMarkdownListBlankLine(stack) {
    if (stack.length <= 1) return;
    var item = stack[stack.length - 1].item;
    item.blocks.push({ type: "blank" });
  }

  function addMarkdownListContinuation(line, stack) {
    var continuation = parseMarkdownListContinuation(line);
    if (!continuation) return;
    var target = null;
    for (var index = stack.length - 1; index >= 1; index -= 1) {
      if (continuation.indent > stack[index].indent) {
        target = stack[index].item;
        break;
      }
    }
    if (!target) target = stack.length > 1 ? stack[stack.length - 1].item : null;
    if (!target) return;
    var blockIndent = target.indent + 1;
    var text = stripMarkdownListContinuationPrefix(line, blockIndent);
    var previous = target.blocks[target.blocks.length - 1];
    if (previous && previous.type === "continuation") {
      previous.lines.push(text);
      return;
    }
    target.blocks.push({
      type: "continuation",
      indent: blockIndent,
      lines: [text],
    });
  }

  function renderListGroups(items, references, footnotes, renderContext) {
    var html = [];
    var index = 0;
    while (index < items.length) {
      var ordered = items[index].ordered;
      var tag = ordered ? "ol" : "ul";
      var group = [];
      while (index < items.length && items[index].ordered === ordered) {
        group.push(items[index]);
        index += 1;
      }
      var attrs = ordered ? renderMarkdownOrderedListStart(group[0]) : "";
      html.push("<" + tag + attrs + ">" + group.map(function (item) {
        return renderListItem(item, references, footnotes, renderContext);
      }).join("") + "</" + tag + ">");
    }
    return html.join("");
  }

  function renderMarkdownOrderedListStart(item) {
    var start = getMarkdownOrderedListStart(item && item.marker);
    return start > 1 ? " start=\"" + start + "\"" : "";
  }

  function getMarkdownOrderedListStart(marker) {
    var info = getMarkdownOrderedListMarkerInfo(marker);
    return info ? info.start : 1;
  }

  function getMarkdownOrderedListMarkerInfo(marker) {
    var match = String(marker || "").match(/^(\d+)([.)])$/);
    if (!match) return null;
    var value = Number(match[1]);
    return {
      start: isFinite(value) && value > 0 ? value : 1,
      delimiter: match[2]
    };
  }

  function getNextMarkdownOrderedListMarker(marker) {
    var info = getMarkdownOrderedListMarkerInfo(marker);
    return info ? (info.start + 1) + info.delimiter : "";
  }

  function renderListBlocks(blocks, references, footnotes, renderContext) {
    var html = [];
    var index = 0;
    blocks = blocks || [];
    while (index < blocks.length) {
      var block = blocks[index];
      if (!block || block.type === "blank") {
        index += 1;
        continue;
      }
      if (block.type === "continuation") {
        html.push(renderListContinuation(block, references, footnotes, renderContext));
        index += 1;
        continue;
      }
      if (block.type === "item") {
        var items = [];
        while (index < blocks.length && blocks[index] && blocks[index].type === "item") {
          items.push(blocks[index].item);
          index += 1;
        }
        html.push(renderListGroups(items, references, footnotes, renderContext));
        continue;
      }
      index += 1;
    }
    return html.join("");
  }

  function renderListItem(item, references, footnotes, renderContext) {
    var taskHtml = "";
    if (item.isTask) {
      taskHtml = "<input class=\"task-check\" type=\"checkbox\"" + (state.mode === "write" ? "" : " disabled") +
        (item.task ? " checked" : "") + " data-md-task-marker=\"" + escapeAttr(item.taskMarker) + "\">";
    }
    return "<li" + (item.isTask ? " class=\"task-item\"" : "") +
      " data-md-indent=\"" + item.indent +
      "\" data-md-marker=\"" + escapeAttr(item.marker) + "\">" +
      taskHtml + renderInline(item.text, references, footnotes, renderContext) +
      renderListBlocks(item.blocks, references, footnotes, renderContext) + "</li>";
  }

  function renderListContinuation(block, references, footnotes, renderContext) {
    return "<div class=\"md-list-continuation\" data-md-list-continuation=\"true\" data-md-indent=\"" +
      Number(block.indent || 0) + "\">" +
      renderQuoteBlocks(block.lines || [], references, footnotes, {}, renderContext) +
      "</div>";
  }

  function findInlineFootnoteEnd(text, start) {
    var depth = 0;
    for (var index = start; index < text.length; index += 1) {
      var character = text.charAt(index);
      if (character === "\\") { index += 1; continue; }
      if (character === "`") {
        var length = countMarkdownBacktickRun(text, index);
        var end = findMarkdownCodeSpanEnd(text, index + length, length);
        if (end !== -1) { index = end + length - 1; continue; }
      }
      if (character === "[") depth += 1;
      if (character === "]") {
        if (!depth) return index;
        depth -= 1;
      }
    }
    return -1;
  }

  function renderInlineFootnote(body, renderContext) {
    var ordinal = renderContext.inlineFootnotes.length + 1;
    var id = "inline-" + ordinal;
    while (renderContext.reservedFootnoteIds[id]) id += "-";
    renderContext.reservedFootnoteIds[id] = true;
    renderContext.inlineFootnotes.push({ id: id, body: body });
    var ref = registerFootnoteReference(id, renderContext);
    return "<sup id=\"" + escapeAttr(ref.anchor) +
      "\" data-md-footnote-ref=\"" + escapeAttr(id) +
      "\" data-md-footnote-index=\"" + ref.index +
      "\" data-md-inline-footnote=\"" + encodeDataAttr(body) +
      "\"><a href=\"#fn-" + escapeAttr(id) + "\">" + ordinal + "</a></sup>";
  }

  function registerFootnoteReference(id, renderContext) {
    var context = renderContext || createMarkdownRenderContext();
    var key = String(id || "");
    var index = (context.footnoteRefCounts[key] || 0) + 1;
    var anchor = index === 1 ? "fnref-" + key : "fnref-" + key + "-" + index;
    context.footnoteRefCounts[key] = index;
    if (!context.footnoteBackrefs[key]) context.footnoteBackrefs[key] = [];
    context.footnoteBackrefs[key].push({ index: index, anchor: anchor });
    return { index: index, anchor: anchor };
  }

  function renderFootnoteBackrefs(id, renderContext) {
    var refs = renderContext && renderContext.footnoteBackrefs && renderContext.footnoteBackrefs[id] || [];
    if (!refs.length) return "";
    var links = refs.map(function (ref) {
      var label = refs.length > 1 ? "back " + ref.index : "back";
      return "<a class=\"footnote-backref\" href=\"#" + escapeAttr(ref.anchor) +
        "\" aria-label=\"Back to footnote reference " + ref.index + "\">" + label + "</a>";
    }).join(" ");
    return " <span class=\"footnote-backrefs\" contenteditable=\"false\">" + links + "</span>";
  }

  function renderFootnotes(footnotes, references, footnoteDefinitions, renderContext) {
    var items = Object.keys(footnotes).map(function (id) {
      var definition = footnoteDefinitions && footnoteDefinitions[id];
      var raw = definition && definition.raw ? definition.raw : formatFootnoteDefinition(id, footnotes[id]);
      var attrs = " id=\"fn-" + escapeAttr(id) +
        "\" data-md-footnote-id=\"" + escapeAttr(id) +
        "\"";
      if (definition && typeof definition.start === "number") {
        attrs += " data-md-line=\"" + Number(definition.start) + "\" data-md-block-type=\"footnote\"";
      }
      attrs += " data-md-raw=\"" + encodeDataAttr(raw) +
        "\" data-md-signature=\"" + encodeDataAttr(normalizeDefinitionBody(footnotes[id])) + "\"";
      return "<li" + attrs + "><div class=\"footnote-body\">" +
        renderFootnoteBody(footnotes[id], references, footnotes) +
        "</div>" + renderFootnoteBackrefs(id, renderContext) + "</li>";
    }).join("");
    (renderContext && renderContext.inlineFootnotes || []).forEach(function (note) {
      // The inline source owns this generated body. Edit it through its reference
      // popover; it must never become a separate serialized definition.
      items += "<li id=\"fn-" + escapeAttr(note.id) + "\" data-md-footnote-id=\"" + escapeAttr(note.id) +
        "\" data-md-inline-footnote-definition=\"true\" contenteditable=\"false\"><div class=\"footnote-body\">" +
        renderFootnoteBody(note.body, references, footnotes) + "</div>" + renderFootnoteBackrefs(note.id, renderContext) + "</li>";
    });
    return "<section class=\"md-footnotes\"><strong>Footnotes</strong><ol>" + items + "</ol></section>";
  }

  function renderFootnoteBody(text, references, footnotes) {
    return renderQuoteBlocks(normalizeDefinitionBody(text).split("\n"), references, footnotes, { preserveSoftBreaks: true });
  }

  function renderInline(source, references, footnotes, renderContext, softBreaks) {
    var stash = [];
    function hold(html) {
      var token = "\u0000" + stash.length + "\u0000";
      stash.push(html);
      return token;
    }
    function resolveHeldTokens(value) {
      // NUL-delimited placeholders keep authored Markdown out of HTML tokens.
      // eslint-disable-next-line no-control-regex
      return String(value || "").replace(/\u0000(\d+)\u0000/g, function (_, index) {
        return stash[Number(index)] || "";
      });
    }
    // Typora parity: math content must reach KaTeX raw — no markdown escape
    // folding and no HTML entities — so \\, \, and & inside $...$ keep their
    // LaTeX meaning. Code spans are carved out first so backtick content
    // still wins over math, and escaped dollars stay literal.
    function holdRawInlineMath(value) {
      var content = String(value == null ? "" : value);
      content = content.replace(/\\\$/g, function () {
        return hold("<span data-md-escaped-punctuation=\"$\">$</span>");
      });
      if (!(state.settings && state.settings.syntaxInlineMath !== false)) return content;
      return content.replace(/\$([^$\n]+)\$/g, function (_, math) {
        return hold("<code class=\"inline-math\" data-md-inline-math=\"" + escapeAttr(math) + "\">" + escapeHtml(math) + "</code>");
      });
    }
    function holdCodeSpansAndMath(value) {
      var text = String(value == null ? "" : value);
      var mathEnabled = state.settings && state.settings.syntaxInlineMath !== false;
      if (mathEnabled && state.settings.latexDelims) {
        text = text.replace(/\\\(([^$\n]+?)\\\)/g, function (_, math) {
          return hold("<code class=\"inline-math\" data-md-inline-math=\"" + escapeAttr(math) + "\" data-md-inline-syntax=\"paren\">" + escapeHtml(math) + "</code>");
        });
        text = text.replace(/\\\[([^]+?)\\\]/g, function (match, math) {
          // plain words in \[...\] are Markdown escaped brackets, not math;
          // leave them for the escape pipeline (TeX cues gate the math path)
          if (!/[\^_{}=+\\]/.test(math)) return match;
          return hold("<code class=\"inline-math\" data-md-inline-math=\"" + escapeAttr(math) + "\" data-md-inline-syntax=\"bracket\">" + escapeHtml(math) + "</code>");
        });
      }
      var output = "";
      var cursor = 0;
      while (cursor < text.length) {
        var ch = text.charAt(cursor);
        if (ch === "\\") {
          if (text.charAt(cursor + 1) === "$") {
            output += hold("<span data-md-escaped-punctuation=\"$\">$</span>");
            cursor += 2;
            continue;
          }
          output += escapeHtml(ch);
          cursor += 1;
          continue;
        }
        if (ch === "`" && !isEscapedMarkdownPosition(text, cursor)) {
          var fenceLength = countMarkdownBacktickRun(text, cursor);
          var bodyStart = cursor + fenceLength;
          var end = findMarkdownCodeSpanEnd(text, bodyStart, fenceLength);
          if (end !== -1) {
            var rawBody = text.slice(bodyStart, end);
            var normalizedBody = normalizeMarkdownCodeSpanBody(escapeHtml(rawBody));
            output += renderMarkdownCodeSpan(fenceLength, escapeHtml(rawBody), normalizedBody, hold);
            cursor = end + fenceLength;
            continue;
          }
        }
        if (ch === "^" && text.charAt(cursor + 1) === "[" && renderContext && !isEscapedMarkdownPosition(text, cursor)) {
          var noteEnd = findInlineFootnoteEnd(text, cursor + 2);
          if (noteEnd !== -1) {
            output += hold(renderInlineFootnote(text.slice(cursor + 2, noteEnd), renderContext));
            cursor = noteEnd + 1;
            continue;
          }
        }
        if (ch === "$" && mathEnabled) {
          var match = /^[^$\n]+\$/.exec(text.slice(cursor + 1));
          if (match) {
            var math = match[0].slice(0, -1);
            output += hold("<code class=\"inline-math\" data-md-inline-math=\"" + escapeAttr(math) + "\">" + escapeHtml(math) + "</code>");
            cursor += 1 + match[0].length;
            continue;
          }
        }
        output += escapeHtml(ch);
        cursor += 1;
      }
      return output;
    }
    var text = holdCodeSpansAndMath(source);
    function renderInlineLabel(label) {
      var content = holdRawInlineMath(String(label || ""));
      content = replaceMarkdownHtmlEntityTokens(content, hold);
      content = replaceEscapedMarkdownPunctuation(content, hold);
      content = content.replace(/\*\*([^*]+)\*\*/g, "<strong data-md-strong-marker=\"**\">$1</strong>");
      content = replaceMarkdownUnderscoreStrongTokens(content);
      content = content.replace(/(^|[^*])\*([^\s*](?:[^*]*[^\s*])?)\*/g, "$1<em data-md-em-marker=\"*\">$2</em>");
      content = replaceMarkdownUnderscoreEmphasisTokens(content);
      content = content.replace(/~~([^~]+)~~/g, "<del>$1</del>");
      if (state.settings && state.settings.syntaxHighlight !== false) content = content.replace(/==([^=]+)==/g, "<mark>$1</mark>");
      if (state.settings && state.settings.syntaxSuperscript) {
        content = content.replace(/\^([^^\s]+)\^/g, "<sup>$1</sup>");
      }
      if (state.settings && state.settings.syntaxSubscript) {
        content = content.replace(/~([^~\s]+)~/g, "<sub>$1</sub>");
      }
      return resolveHeldTokens(content);
    }

    if (softBreaks !== undefined) {
      var inlineLines = text.split("\n");
      text = inlineLines.map(function (line, index) {
        if (index === inlineLines.length - 1) return line;
        var hardBreak = getMarkdownHardBreakKind(line);
        return (hardBreak ? stripMarkdownHardBreak(line, hardBreak) : line) + hold(hardBreak
          ? '<br data-md-hard-break="' + hardBreak + '">'
          : softBreaks ? '<br data-md-soft-break="true">' : " ");
      }).join("");
    }
    text = replaceSafeInlineHtmlTokens(text, hold);
    text = replaceMarkdownAngleAutolinkTokens(text, hold);
    text = replaceMarkdownReferenceImageTokens(text, references, hold);
    text = replaceMarkdownResourceTokens(text, "![", function (alt, payload) {
      var parsed = parseMarkdownLinkPayload(payload);
      var safe = sanitizeUrl(parsed.destination);
      var altText = unescapeMarkdownPunctuation(alt);
      if (!safe) return hold("<span class=\"image-fallback\">" + altText + "</span>");
      return hold("<img class=\"md-image\" src=\"" + safe + "\" alt=\"" + escapeAttr(altText) + "\" title=\"" + escapeAttr(parsed.title || "") + "\">");
    });
    text = replaceMarkdownResourceTokens(text, "[", function (label, payload) {
      var parsed = parseMarkdownLinkPayload(payload);
      var safe = parsed.destination === "" ? "" : sanitizeUrl(parsed.destination) || "#";
      return hold("<a href=\"" + safe + "\" title=\"" + escapeAttr(parsed.title || "") + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + renderInlineLabel(label) + "</a>");
    });
    text = replaceMarkdownReferenceTokens(text, references, hold, renderInlineLabel);
    text = replaceMarkdownHtmlEntityTokens(text, hold);
    text = replaceEscapedMarkdownPunctuation(text, hold);
    text = text.replace(/!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, function (_, target, alias) {
      return hold(renderWikiEmbedHtml(target, alias));
    });
    text = text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, function (_, target, alias) {
      var display = alias || target;
      return hold("<span class=\"wiki-link\" data-md-wiki-target=\"" + escapeAttr(target) +
        "\" data-md-wiki-alias=\"" + escapeAttr(alias || "") + "\">" + display + "</span>");
    });
    text = text.replace(/\[\^([^\]]+)\]/g, function (_, id) {
      var label = footnotes[id] ? id : id + "?";
      var ref = registerFootnoteReference(id, renderContext);
      return hold("<sup id=\"" + escapeAttr(ref.anchor) +
        "\" data-md-footnote-ref=\"" + escapeAttr(id) +
        "\" data-md-footnote-index=\"" + ref.index +
        "\"><a href=\"#fn-" + escapeAttr(id) + "\">" + escapeHtml(label) + "</a></sup>");
    });
    if (autolinkEnabled()) text = text.replace(/(^|[\s>])((?:https?:\/\/|mailto:)[^\s<]+)/g, function (_, lead, value) {
      var token = splitAutolinkToken(value);
      return lead + hold("<a href=\"" + (sanitizeUrl(token.href) || "#") +
        "\" data-md-autolink=\"true\" target=\"_blank\" rel=\"noopener noreferrer\">" + token.href + "</a>") + token.trailing;
    });
    if (autolinkEnabled()) text = text.replace(/(^|[\s>])((?:www\.)[^\s<]+)/g, function (_, lead, value) {
      var token = splitAutolinkToken(value);
      if (!/^www\.[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?:[/?#][^\s<]*)?$/i.test(token.href)) return lead + value;
      return lead + hold("<a href=\"" + (sanitizeUrl("https://" + token.href) || "#") +
        "\" data-md-autolink=\"true\" data-md-autolink-style=\"www\" data-md-autolink-raw=\"" + encodeDataAttr(token.href) +
        "\" target=\"_blank\" rel=\"noopener noreferrer\">" + token.href + "</a>") + token.trailing;
    });
    if (autolinkEnabled()) text = text.replace(/(^|[\s>])([^\s<>]*@[^\s<>]+)/g, function (_, lead, value) {
      var token = splitAutolinkToken(value);
      if (!isMarkdownEmailAutolinkTarget(token.href)) return lead + value;
      return lead + hold("<a href=\"" + (sanitizeUrl("mailto:" + token.href) || "#") +
        "\" data-md-autolink=\"true\" data-md-autolink-style=\"email\" data-md-autolink-raw=\"" + encodeDataAttr(token.href) +
        "\" target=\"_blank\" rel=\"noopener noreferrer\">" + token.href + "</a>") + token.trailing;
    });
    text = text.replace(/(^|[\s>])@([A-Za-z0-9_-]+)/g, function (_, lead, name) {
      return lead + hold("<span class=\"mention\">@" + name + "</span>");
    });
    text = text.replace(/\*\*([^*]+)\*\*/g, "<strong data-md-strong-marker=\"**\">$1</strong>");
    text = replaceMarkdownUnderscoreStrongTokens(text);
    text = text.replace(/(^|[^*])\*([^\s*](?:[^*]*[^\s*])?)\*/g, "$1<em data-md-em-marker=\"*\">$2</em>");
    text = replaceMarkdownUnderscoreEmphasisTokens(text);
    text = text.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    if (state.settings && state.settings.syntaxHighlight !== false) text = text.replace(/==([^=]+)==/g, "<mark>$1</mark>");
    if (state.settings && state.settings.syntaxSuperscript) {
      text = text.replace(/\^([^^\s]+)\^/g, "<sup>$1</sup>");
    }
    if (state.settings && state.settings.syntaxSubscript) {
      text = text.replace(/~([^~\s]+)~/g, "<sub>$1</sub>");
    }
    text = text.replace(/&lt;kbd&gt;([\s\S]+?)&lt;\/kbd&gt;/g, function (_, key) {
      return hold("<kbd>" + normalizeKbdText(key) + "</kbd>");
    });

    return resolveHeldTokens(text);
  }

  function renderWikiEmbedHtml(target, alias) {
    var wikiTarget = normalizeMarkdownWikiPart(target) || "Embed";
    var wikiAlias = normalizeMarkdownWikiPart(alias || "");
    var display = wikiAlias || wikiTarget;
    var attrs = " data-md-wiki-target=\"" + escapeAttr(wikiTarget) +
      "\" data-md-wiki-alias=\"" + escapeAttr(wikiAlias) + "\" contenteditable=\"false\"";
    var safeImage = getWikiEmbedImageUrl(wikiTarget);
    if (safeImage) {
      return "<span class=\"wiki-embed wiki-embed-image\"" + attrs + "><span class=\"wiki-embed-label\">Embed</span>" +
        "<img class=\"md-image\" src=\"" + safeImage + "\" alt=\"" + escapeAttr(display) + "\"></span>";
    }
    return "<span class=\"wiki-embed\"" + attrs + "><span class=\"wiki-embed-label\">Embed</span><span class=\"wiki-embed-title\">" +
      escapeHtml(display) + "</span></span>";
  }

  function getWikiEmbedImageUrl(target) {
    var value = normalizeMarkdownDestination(target || "");
    if (!/\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#].*)?$/i.test(value) && !/^data:image\//i.test(value)) return "";
    return sanitizeUrl(value);
  }

  function replaceSafeInlineHtmlTokens(value, hold) {
    var text = String(value || "");
    text = text.replace(/&lt;br\s*\/?&gt;/gi, function () {
      return hold("<br data-md-html-inline=\"br\">");
    });
    return text.replace(/&lt;(kbd|sup|sub|small|mark|ins|del|s|u)(?:\s+[\s\S]*?)?&gt;([\s\S]*?)&lt;\/\1&gt;/gi, function (_, tag, content) {
      var name = String(tag || "").toLowerCase();
      if (!isSafeInlineHtmlTag(name)) return "";
      return hold("<" + name + " data-md-html-inline=\"" + escapeAttr(name) + "\">" + content + "</" + name + ">");
    });
  }

  function isSafeInlineHtmlTag(tag) {
    return /^(?:br|kbd|sup|sub|small|mark|ins|del|s|u)$/.test(String(tag || "").toLowerCase());
  }

  function replaceMarkdownAngleAutolinkTokens(value, hold) {
    return String(value || "").replace(/&lt;([^<>\s]+)&gt;/g, function (match, rawTarget) {
      var rawSource = decodeHtmlText(rawTarget);
      var target = decodeHtmlText(rawSource);
      var href = "";
      var label = target;
      if (/^(https?:\/\/|mailto:)[^\s<>]*$/i.test(target)) {
        href = target;
      } else if (isMarkdownEmailAutolinkTarget(target)) {
        href = "mailto:" + target;
      }
      if (!href) return match;
      var safe = sanitizeUrl(href);
      if (!safe) return match;
      return hold("<a href=\"" + safe +
        "\" data-md-autolink=\"true\" data-md-autolink-style=\"angle\" data-md-autolink-raw=\"" + encodeDataAttr(rawSource) +
        "\" target=\"_blank\" rel=\"noopener noreferrer\">" + escapeHtml(label) + "</a>");
    });
  }

  function replaceMarkdownUnderscoreStrongTokens(value) {
    return String(value || "").replace(/(^|[^A-Za-z0-9_])__([^_\n]+)__(?=$|[^A-Za-z0-9_])/g,
      "$1<strong data-md-strong-marker=\"__\">$2</strong>");
  }

  function replaceMarkdownUnderscoreEmphasisTokens(value) {
    return String(value || "").replace(/(^|[^A-Za-z0-9_])_([^_\n]+)_(?=$|[^A-Za-z0-9_])/g,
      "$1<em data-md-em-marker=\"_\">$2</em>");
  }


  function findMarkdownCodeSpanEnd(text, start, fenceLength) {
    for (var index = start; index < text.length; index += 1) {
      if (text.charAt(index) !== "`") continue;
      var tickLength = countMarkdownBacktickRun(text, index);
      if (tickLength === fenceLength) return index;
      index += tickLength - 1;
    }
    return -1;
  }

  function normalizeMarkdownCodeSpanBody(value) {
    var text = String(value || "").replace(/\r?\n/g, " ");
    if (/^ .+ $/.test(text) && /[^ ]/.test(text.slice(1, -1))) {
      return text.slice(1, -1);
    }
    return text;
  }

  function renderMarkdownCodeSpan(fenceLength, rawBody, normalizedBody, hold) {
    var raw = decodeHtmlText(rawBody);
    var normalized = decodeHtmlText(normalizedBody);
    return hold("<code data-md-code-span=\"true\" data-md-code-fence=\"" + fenceLength +
      "\" data-md-code-raw=\"" + encodeDataAttr(raw) +
      "\" data-md-code-text=\"" + encodeDataAttr(normalized) + "\">" + normalizedBody + "</code>");
  }

  function replaceMarkdownHtmlEntityTokens(value, hold) {
    return String(value || "").replace(/&amp;(#\d+|#x[0-9A-Fa-f]+|[A-Za-z][A-Za-z0-9]+);/g, function (match, body) {
      var raw = "&" + body + ";";
      var decoded = decodeMarkdownHtmlEntity(body);
      if (!decoded) return match;
      return hold("<span data-md-html-entity=\"" + encodeDataAttr(raw) + "\">" + escapeHtml(decoded) + "</span>");
    });
  }

  function decodeMarkdownHtmlEntity(body) {
    var value = String(body || "");
    var named = {
      amp: "&",
      lt: "<",
      gt: ">",
      quot: "\"",
      apos: "'",
      nbsp: "\u00a0",
      copy: "\u00a9",
      reg: "\u00ae",
      trade: "\u2122",
      ndash: "\u2013",
      mdash: "\u2014",
      hellip: "\u2026",
    };
    var lower = value.toLowerCase();
    var code;
    if (Object.prototype.hasOwnProperty.call(named, lower)) return named[lower];
    if (/^#x[0-9a-f]+$/i.test(value)) {
      code = parseInt(value.slice(2), 16);
    } else if (/^#\d+$/.test(value)) {
      code = parseInt(value.slice(1), 10);
    } else {
      return "";
    }
    if (!isFinite(code) || code <= 0 || code > 0x10FFFF || code >= 0xD800 && code <= 0xDFFF) return "";
    if (code <= 0xFFFF) return String.fromCharCode(code);
    code -= 0x10000;
    return String.fromCharCode(0xD800 + (code >> 10), 0xDC00 + (code & 0x3FF));
  }

  function replaceMarkdownResourceTokens(value, marker, render) {
    var text = String(value || "");
    var output = "";
    var cursor = 0;
    while (cursor < text.length) {
      var start = text.indexOf(marker, cursor);
      if (start === -1) {
        output += text.slice(cursor);
        break;
      }
      if (isEscapedMarkdownPosition(text, start)) {
        output += text.slice(cursor, start + marker.length);
        cursor = start + marker.length;
        continue;
      }
      var labelStart = start + marker.length;
      var labelEnd = findMarkdownLinkLabelEnd(text, labelStart);
      if (labelEnd === -1 || text.charAt(labelEnd + 1) !== "(") {
        output += text.slice(cursor, start + marker.length);
        cursor = start + marker.length;
        continue;
      }
      var payloadStart = labelEnd + 2;
      var payloadEnd = findMarkdownLinkPayloadEnd(text, payloadStart);
      if (payloadEnd === -1) {
        output += text.slice(cursor, start + marker.length);
        cursor = start + marker.length;
        continue;
      }
      output += text.slice(cursor, start) + render(text.slice(labelStart, labelEnd), text.slice(payloadStart, payloadEnd));
      cursor = payloadEnd + 1;
    }
    return output;
  }

  function replaceMarkdownReferenceTokens(value, references, hold, renderLabel) {
    var text = String(value || "");
    var output = "";
    var cursor = 0;
    while (cursor < text.length) {
      var start = text.indexOf("[", cursor);
      if (start === -1) {
        output += text.slice(cursor);
        break;
      }
      if (text.charAt(start - 1) === "!" || text.charAt(start - 1) === "[" || isEscapedMarkdownPosition(text, start)) {
        output += text.slice(cursor, start + 1);
        cursor = start + 1;
        continue;
      }
      var labelStart = start + 1;
      var labelEnd = findMarkdownLinkLabelEnd(text, labelStart);
      if (labelEnd === -1 || text.charAt(labelEnd + 1) === "]") {
        output += text.slice(cursor, start + 1);
        cursor = start + 1;
        continue;
      }
      var label = text.slice(labelStart, labelEnd);
      if (!label || label.charAt(0) === "^") {
        output += text.slice(cursor, labelEnd + 1);
        cursor = labelEnd + 1;
        continue;
      }
      var next = text.charAt(labelEnd + 1);
      if (next === "(") {
        output += text.slice(cursor, labelEnd + 1);
        cursor = labelEnd + 1;
        continue;
      }
      if (next === "[") {
        var refEnd = findMarkdownReferenceLabelEnd(text, labelEnd + 2);
        if (refEnd !== -1) {
          var explicitId = text.slice(labelEnd + 2, refEnd);
          var refKey = normalizeMarkdownReferenceKey(explicitId || label);
          var explicitRef = references[refKey];
          if (explicitRef) {
            output += text.slice(cursor, start) + renderMarkdownReferenceLink(label, explicitId || label, explicitRef, explicitId ? "full" : "collapsed", hold, renderLabel);
            cursor = refEnd + 1;
            continue;
          }
          output += text.slice(cursor, refEnd + 1);
          cursor = refEnd + 1;
          continue;
        }
        output += text.slice(cursor, labelEnd + 1);
        cursor = labelEnd + 1;
        continue;
      }
      var key = normalizeMarkdownReferenceKey(label);
      var shortcutRef = references[key];
      if (shortcutRef) {
        output += text.slice(cursor, start) + renderMarkdownReferenceLink(label, label, shortcutRef, "shortcut", hold, renderLabel);
        cursor = labelEnd + 1;
        continue;
      }
      output += text.slice(cursor, start + 1);
      cursor = start + 1;
    }
    return output;
  }

  function replaceMarkdownReferenceImageTokens(value, references, hold) {
    var text = String(value || "");
    var output = "";
    var cursor = 0;
    while (cursor < text.length) {
      var start = text.indexOf("![", cursor);
      if (start === -1) {
        output += text.slice(cursor);
        break;
      }
      if (isEscapedMarkdownPosition(text, start)) {
        output += text.slice(cursor, start + 2);
        cursor = start + 2;
        continue;
      }
      var labelStart = start + 2;
      var labelEnd = findMarkdownLinkLabelEnd(text, labelStart);
      if (labelEnd === -1 || text.charAt(labelEnd + 1) === "]") {
        output += text.slice(cursor, start + 2);
        cursor = start + 2;
        continue;
      }
      var alt = text.slice(labelStart, labelEnd);
      if (text.charAt(labelEnd + 1) === "(") {
        output += text.slice(cursor, labelEnd + 1);
        cursor = labelEnd + 1;
        continue;
      }
      if (text.charAt(labelEnd + 1) === "[") {
        var refEnd = findMarkdownReferenceLabelEnd(text, labelEnd + 2);
        if (refEnd !== -1) {
          var explicitId = text.slice(labelEnd + 2, refEnd);
          var refKey = normalizeMarkdownReferenceKey(explicitId || alt);
          var explicitRef = references[refKey];
          if (explicitRef) {
            output += text.slice(cursor, start) + renderMarkdownReferenceImage(alt, explicitId || alt, explicitRef, explicitId ? "full" : "collapsed", hold);
            cursor = refEnd + 1;
            continue;
          }
          output += text.slice(cursor, refEnd + 1);
          cursor = refEnd + 1;
          continue;
        }
        output += text.slice(cursor, labelEnd + 1);
        cursor = labelEnd + 1;
        continue;
      }
      var key = normalizeMarkdownReferenceKey(alt);
      var shortcutRef = references[key];
      if (shortcutRef) {
        output += text.slice(cursor, start) + renderMarkdownReferenceImage(alt, alt, shortcutRef, "shortcut", hold);
        cursor = labelEnd + 1;
        continue;
      }
      output += text.slice(cursor, start + 2);
      cursor = start + 2;
    }
    return output;
  }

  function renderMarkdownReferenceImage(alt, id, ref, style, hold) {
    var safe = sanitizeUrl(ref.href);
    var altText = unescapeMarkdownPunctuation(alt);
    if (!safe) return hold("<span class=\"image-fallback\">" + altText + "</span>");
    return hold("<img class=\"md-image\" src=\"" + safe +
      "\" alt=\"" + escapeAttr(altText) +
      "\" title=\"" + escapeAttr(ref.title || "") +
      "\" data-md-reference-kind=\"image" +
      "\" data-md-reference-id=\"" + escapeAttr(id) +
      "\" data-md-reference-href=\"" + escapeAttr(ref.href) +
      "\" data-md-reference-title=\"" + escapeAttr(ref.title || "") +
      "\" data-md-reference-style=\"" + escapeAttr(style || "full") + "\">");
  }

  function renderMarkdownReferenceLink(label, id, ref, style, hold, renderLabel) {
    var labelHtml = typeof renderLabel === "function" ? renderLabel(label) : unescapeMarkdownPunctuation(label);
    return hold("<a href=\"" + (sanitizeUrl(ref.href) || "#") +
      "\" title=\"" + escapeAttr(ref.title) +
      "\" data-md-reference-id=\"" + escapeAttr(id) +
      "\" data-md-reference-href=\"" + escapeAttr(ref.href) +
      "\" data-md-reference-title=\"" + escapeAttr(ref.title) +
      "\" data-md-reference-style=\"" + escapeAttr(style || "full") +
      "\" target=\"_blank\" rel=\"noopener noreferrer\">" + labelHtml + "</a>");
  }

  function findMarkdownReferenceLabelEnd(text, start) {
    for (var index = start; index < text.length; index += 1) {
      if (text.charAt(index) === "\\" && index + 1 < text.length) {
        index += 1;
      } else if (text.charAt(index) === "]") {
        return index;
      }
    }
    return -1;
  }

  function findMarkdownLinkPayloadEnd(text, start) {
    var depth = 0;
    for (var index = start; index < text.length; index += 1) {
      var character = text.charAt(index);
      if (character === "\\" && index + 1 < text.length) {
        index += 1;
      } else if (character === "(") {
        depth += 1;
      } else if (character === ")") {
        if (!depth) return index;
        depth -= 1;
      }
    }
    return -1;
  }

  function replaceEscapedMarkdownPunctuation(value, hold) {
    return String(value || "").replace(/\\(&lt;|&gt;|&amp;|&quot;|&#39;|[!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~])/g, function (_, character) {
      var display = decodeEscapedMarkdownPunctuation(character);
      return hold("<span data-md-escaped-punctuation=\"" + escapeAttr(display) + "\">" + escapeHtml(display) + "</span>");
    });
  }

  function unescapeMarkdownPunctuation(value) {
    return String(value || "").replace(/\\(&lt;|&gt;|&amp;|&quot;|&#39;|[!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~])/g, function (_, character) {
      return escapeHtml(decodeEscapedMarkdownPunctuation(character));
    });
  }

  function decodeEscapedMarkdownPunctuation(character) {
    var entities = {
      "&lt;": "<",
      "&gt;": ">",
      "&amp;": "&",
      "&quot;": "\"",
      "&#39;": "'",
    };
    return entities[character] || character;
  }

  function isEscapedMarkdownPosition(text, index) {
    var slashes = 0;
    for (var cursor = index - 1; cursor >= 0 && text.charAt(cursor) === "\\"; cursor -= 1) {
      slashes += 1;
    }
    return slashes % 2 === 1;
  }

  function findMarkdownLinkLabelEnd(text, start) {
    var depth = 0;
    for (var index = start; index < text.length; index += 1) {
      if (text.charAt(index) === "\\" && index + 1 < text.length) {
        index += 1;
      } else if (text.charAt(index) === "[") {
        depth += 1;
      } else if (text.charAt(index) === "]") {
        if (!depth) return index;
        depth -= 1;
      }
    }
    return -1;
  }

  function decodeMarkdownAttribute(value) {
    // Remove the renderer's HTML escaping, then decode Markdown escapes and
    // entities once. Escaped ampersands must not become entity syntax again.
    return decodeHtmlText(value).replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~])|&(?:#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]+);/g, function (match, punctuation) {
      return punctuation === undefined ? decodeHtmlText(match) : punctuation;
    });
  }

  function parseMarkdownLinkPayload(payload) {
    var text = String(payload || "").trim();
    var title = "";
    var titleMatch = text.match(/^(.*?)\s+(?:&quot;([\s\S]*)&quot;|&#39;([\s\S]*)&#39;|\(([^()]*)\))\s*$/);
    if (titleMatch) {
      text = titleMatch[1].trim();
      title = decodeMarkdownAttribute(titleMatch[2] || titleMatch[3] || titleMatch[4] || "");
    }
    return {
      destination: normalizeMarkdownLinkDestination(decodeMarkdownAttribute(text)),
      title: title,
    };
  }

  function parseMarkdownReferenceDefinition(line) {
    var definition = parseMarkdownReferenceDefinitionLabel(line);
    if (!definition || definition.label.charAt(0) === "^") return null;
    var payload = parseMarkdownReferencePayload(definition.payload);
    if (!payload.destination) return null;
    return {
      id: normalizeMarkdownLabel(definition.label),
      key: normalizeMarkdownReferenceKey(definition.label),
      href: normalizeMarkdownLinkDestination(payload.destination),
      title: payload.title || "",
    };
  }

  function parseMarkdownReferenceDefinitionLabel(line) {
    var text = String(line || "");
    var start = text.match(/^ {0,3}\[/);
    if (!start) return null;
    var labelStart = start[0].length;
    var labelEnd = findMarkdownLinkLabelEnd(text, labelStart);
    if (labelEnd === -1 || text.charAt(labelEnd + 1) !== ":") return null;
    var label = text.slice(labelStart, labelEnd);
    if (!label) return null;
    return {
      label: label,
      payload: text.slice(labelEnd + 2),
    };
  }

  function parseMarkdownReferencePayload(payload) {
    var text = String(payload || "").trim();
    if (!text) return { destination: "", title: "" };
    var destination;
    var rest;
    var angle = text.match(/^<([^>\n]*)>\s*(.*)$/);
    if (angle) {
      destination = angle[1].trim();
      rest = angle[2] || "";
    } else {
      var bare = text.match(/^(\S+)(?:\s+([\s\S]*))?$/);
      if (!bare) return { destination: "", title: "" };
      destination = bare[1];
      rest = bare[2] || "";
    }
    return {
      destination: destination,
      title: parseMarkdownReferenceTitle(rest),
    };
  }

  function parseMarkdownReferenceTitle(value) {
    var text = String(value || "").trim();
    if (!text) return "";
    var title = text.match(/^(?:"([\s\S]*)"|'([\s\S]*)'|\(([^()]*)\))\s*$/);
    if (!title) return "";
    return title[1] || title[2] || title[3] || "";
  }

  function parseMarkdownReferenceTitleLine(line) {
    var match = /^(?:[ \t]+)(?:"([\s\S]*)"|'([\s\S]*)'|\(([^()]*)\))\s*$/.exec(String(line || ""));
    if (!match) return null;
    return match[1] || match[2] || match[3] || "";
  }

  function normalizeMarkdownLinkDestination(value) {
    var text = String(value || "").trim();
    if (text.slice(0, 4) === "&lt;" && text.slice(-4) === "&gt;") {
      text = text.slice(4, -4).trim();
    } else if (text.charAt(0) === "<" && text.charAt(text.length - 1) === ">") {
      text = text.slice(1, -1).trim();
    }
    return text.replace(/\\([()<>])/g, "$1");
  }

  function splitAutolinkToken(value) {
    var href = String(value || "");
    var trailing = "";
    while (/[.,!?;:]$/.test(href)) {
      trailing = href.charAt(href.length - 1) + trailing;
      href = href.slice(0, -1);
    }
    while (/[)\]}]$/.test(href) && hasUnmatchedClosingAutolinkPunctuation(href)) {
      trailing = href.charAt(href.length - 1) + trailing;
      href = href.slice(0, -1);
    }
    return { href: href, trailing: trailing };
  }

  function isMarkdownEmailAutolinkTarget(value) {
    return /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/.test(String(value || ""));
  }

  function hasUnmatchedClosingAutolinkPunctuation(value) {
    var pairs = { ")": "(", "]": "[", "}": "{" };
    var close = String(value || "").slice(-1);
    var open = pairs[close];
    if (!open) return false;
    var opens = 0;
    var closes = 0;
    for (var index = 0; index < value.length; index += 1) {
      var character = value.charAt(index);
      if (character === open) opens += 1;
      if (character === close) closes += 1;
    }
    return closes > opens;
  }

  function isTableStart(lines, index) {
    return /\|/.test(lines[index] || "") && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[index + 1] || "");
  }

  function splitTableRow(row) {
    var text = String(row || "").trim();
    if (text.charAt(0) === "|") text = text.slice(1);
    if (text.charAt(text.length - 1) === "|" && !isEscapedMarkdownPipe(text, text.length - 1)) text = text.slice(0, -1);
    var cells = [];
    var current = "";
    var codeFenceLength = 0;
    for (var index = 0; index < text.length; index += 1) {
      var character = text.charAt(index);
      if (character === "`" && !isEscapedMarkdownPipe(text, index)) {
        var tickLength = countMarkdownBacktickRun(text, index);
        if (!codeFenceLength) {
          codeFenceLength = tickLength;
        } else if (tickLength === codeFenceLength) {
          codeFenceLength = 0;
        }
        current += text.slice(index, index + tickLength);
        index += tickLength - 1;
      } else if (character === "|" && !codeFenceLength && !isEscapedMarkdownPipe(text, index)) {
        cells.push(current);
        current = "";
      } else {
        current += character;
      }
    }
    cells.push(current);
    return cells.map(function (cell) {
      return decodeMarkdownTableCell(cell.trim());
    });
  }

  function isEscapedMarkdownPipe(text, index) {
    var count = 0;
    var cursor = index - 1;
    while (cursor >= 0 && text.charAt(cursor) === "\\") {
      count += 1;
      cursor -= 1;
    }
    return count % 2 === 1;
  }

  function countMarkdownBacktickRun(text, index) {
    var cursor = index;
    while (cursor < text.length && text.charAt(cursor) === "`") cursor += 1;
    return cursor - index;
  }

  function decodeMarkdownTableCell(value) {
    return String(value || "").replace(/\\\|/g, "|");
  }

  function escapeMarkdownTableCell(value) {
    return String(value || "").replace(/\r\n?/g, "\n").replace(/\n+/g, " ").replace(/\|/g, "\\|").trim();
  }

  function normalizeTableAlign(value) {
    var align = String(value || "").toLowerCase().trim();
    if (align === "center" || align === "right") return align;
    return "left";
  }

  function getTableAlignMarker(align) {
    align = normalizeTableAlign(align);
    if (align === "center") return ":---:";
    if (align === "right") return "---:";
    return "---";
  }

  function getTableCellAlign(cell) {
    if (!cell || !cell.getAttribute) return "left";
    var dataAlign = cell.getAttribute("data-md-align") || "";
    if (dataAlign) return normalizeTableAlign(dataAlign);
    var styleAlign = cell.style && cell.style.textAlign || "";
    if (!styleAlign) {
      var styleText = cell.getAttribute("style") || "";
      var match = styleText.match(/text-align\s*:\s*(left|center|right)/i);
      styleAlign = match ? match[1] : "";
    }
    return normalizeTableAlign(styleAlign);
  }

  function getTableBodyColumnAlign(table, colIndex) {
    var rows = table ? table.querySelectorAll("tbody tr") : [];
    for (var index = 0; index < rows.length; index += 1) {
      if (rows[index].children[colIndex]) return getTableCellAlign(rows[index].children[colIndex]);
    }
    return "left";
  }

  function isBlockStarter(lines, index) {
    var line = lines[index] || "";
    return Boolean(parseMarkdownAtxHeading(line)) ||
      Boolean(parseMarkdownFenceStart(line)) ||
      isMarkdownCommentStart(line) ||
      isMarkdownHtmlBlockStart(line) ||
      Boolean(collectDollarMathBlock(lines, index)) ||
      /^>/.test(line) ||
      isMarkdownListLine(line) ||
      Boolean(parseMarkdownReferenceDefinition(line)) ||
      Boolean(parseMarkdownThematicBreak(line)) ||
      isTableStart(lines, index);
  }

  function isMarkdownListLine(line) {
    return /^\s*(?:[-+*]|\d+[.)])(?:\s+.*)?$/.test(String(line || ""));
  }

  function collectMarkdownListBlock(lines, start) {
    var blockLines = [];
    var index = start;
    var firstItem = parseMarkdownListItem(lines[start]);
    var pendingBlankLines = [];
    while (index < lines.length) {
      var line = lines[index];
      var item = parseMarkdownListItem(line);
      // Adjacent top-level lists own separate source intervals, even when
      // their nested items or source indentation use different spellings.
      if (blockLines.length && item && item.indent <= firstItem.indent &&
          (item.ordered !== firstItem.ordered || (item.ordered ? item.marker.slice(-1) !== firstItem.marker.slice(-1) : item.marker !== firstItem.marker))) break;
      if (isMarkdownListLine(line) || blockLines.length && isMarkdownListContinuationLine(line)) {
        while (pendingBlankLines.length) blockLines.push(pendingBlankLines.shift());
        blockLines.push(line);
        index += 1;
        continue;
      }
      if (blockLines.length && !String(line || "").trim()) {
        var nextLine = lines[index + 1];
        if (isMarkdownListLine(nextLine) || isMarkdownListContinuationLine(nextLine)) {
          pendingBlankLines.push(line);
          index += 1;
          continue;
        }
      }
      break;
    }
    return { lines: blockLines, end: index };
  }

  function isMarkdownListContinuationLine(line) {
    return Boolean(parseMarkdownListContinuation(line));
  }

  function parseMarkdownListContinuation(line) {
    var match = String(line || "").match(/^([ \t]+)(\S[\s\S]*)$/);
    if (!match || isMarkdownListLine(line)) return null;
    var width = match[1].replace(/\t/g, "  ").length;
    if (width < 2) return null;
    return {
      indent: Math.max(1, Math.floor(width / 2)),
      width: width,
    };
  }

  function stripMarkdownListContinuationPrefix(line, indent) {
    var text = String(line || "");
    var targetWidth = Math.max(1, Number(indent) || 1) * 2;
    var width = 0;
    var index = 0;
    while (index < text.length && width < targetWidth) {
      var character = text.charAt(index);
      if (character === " ") {
        width += 1;
        index += 1;
        continue;
      }
      if (character === "\t") {
        width += 2;
        index += 1;
        continue;
      }
      break;
    }
    return text.slice(index);
  }

  function isIndentedCodeLine(line) {
    return /^( {4}|\t)/.test(String(line || ""));
  }

  function stripIndentedCodePrefix(line) {
    return String(line || "").replace(/^(?: {4}|\t)/, "");
  }

  function isMarkdownCommentStart(line) {
    return /^ {0,3}<!--/.test(String(line || ""));
  }

  function isMarkdownCommentEnd(line) {
    return /-->/.test(String(line || ""));
  }

  function parseMarkdownAtxHeading(line) {
    var match = /^( {0,3})(#{1,6})(?:[ \t]+|$)([^\n]*)$/.exec(String(line || ""));
    if (!match) return null;
    var text = (match[3] || "").replace(/[ \t]+$/g, "");
    var closing = false;
    var closingMatch = /^(.*?)[ \t]+#{1,}[ \t]*$/.exec(text);
    if (closingMatch) {
      text = closingMatch[1].replace(/[ \t]+$/g, "");
      closing = true;
    }
    return { level: match[2].length, text: text, closing: closing };
  }

  function parseMarkdownThematicBreak(line) {
    var text = String(line || "");
    var match = /^( {0,3})([-*_])(?:[ \t]*\2){2,}[ \t]*$/.exec(text);
    if (!match) return null;
    return {
      marker: match[2],
      raw: text.replace(/[ \t]+$/g, ""),
    };
  }

  function parseMarkdownFenceStart(line) {
    var match = /^( {0,3})(`{3,}|~{3,})[ \t]*([^\n]*)$/.exec(String(line || ""));
    if (!match) return null;
    var marker = match[2];
    var info = match[3] || "";
    if (marker.charAt(0) === "`" && /`/.test(info)) return null;
    return { marker: marker, info: info, indent: match[1].length };
  }

  function isMarkdownFenceClose(line, marker) {
    var value = String(line || "");
    var character = String(marker || "").charAt(0);
    var length = String(marker || "").length;
    if (!character || length < 3) return false;
    var pattern = new RegExp("^ {0,3}" + (character === "`" ? "`" : "~") + "{" + length + ",}[ \t]*$");
    return pattern.test(value);
  }

  function isMarkdownHtmlBlockStart(line) {
    return Boolean(getMarkdownHtmlBlockTag(line));
  }

  function getMarkdownHtmlBlockTag(line) {
    var match = /^ {0,3}<\/?([A-Za-z][A-Za-z0-9-]*)(?:\s|>|\/>)/.exec(String(line || ""));
    if (!match) return "";
    return /^(address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|pre|script|section|source|style|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)$/i.test(match[1]) ? match[1].toLowerCase() : "";
  }

  function isSingleLineMarkdownHtmlBlock(line, tag) {
    var text = String(line || "");
    if (!tag) return true;
    if (/\/>\s*$/.test(text)) return true;
    if (/^(base|col|hr|link|param|source|track)$/i.test(tag)) return true;
    return isMarkdownHtmlBlockClosingLine(text, tag);
  }

  function isMarkdownHtmlBlockClosingLine(line, tag) {
    if (!tag) return false;
    return new RegExp("<\\/" + tag + "\\s*>", "i").test(String(line || ""));
  }

  function getSetextHeadingLevel(line) {
    var match = /^( {0,3})(=+|-+)\s*$/.exec(String(line || ""));
    if (!match) return 0;
    if (match[2].charAt(0) === "=") return 1;
    if (match[2].charAt(0) === "-") return 2;
    return 0;
  }

  function renderDocumentPanels(parsed) {
    renderOutline(parsed.outline);
    renderBlocks(parsed.blocks);
    renderMeta(parsed.frontmatter);
    renderReferences(parsed);
  }

  function outlineItemText(item) {
    return String(item.text || "").replace(/\\\$|\\\(|\\\)|\\\[|\\\]/g, "");
  }

  function emptyNavigationText(tab) {
    var isZh = getUiLanguage() === "zh-CN";
    return tab === "outline" ? (isZh ? "\u6682\u65e0\u6807\u9898" : "No headings")
      : (isZh ? "\u6682\u65e0\u5757" : "No blocks");
  }

  function renderOutline(items) {
    if (nativeShell.workspaceEnabled) return;
    if (!items.length) {
      outlinePanel.innerHTML = '<div class="outline-empty">' + emptyNavigationText("outline") + "</div>";
      return;
    }
    outlinePanel.innerHTML = items.map(function (item) {
      // math delimiters are noise in the sidebar; show the bare TeX instead
      var outlineText = outlineItemText(item);
      return "<button class=\"outline-item\" data-line=\"" + item.line + "\" style=\"padding-left:" + (8 + item.level * 8) +
        "px\"><span class=\"outline-level\">H" + item.level + "</span><span class=\"outline-text\">" +
        escapeHtml(outlineText) + "</span></button>";
    }).join("");
    outlinePanel.querySelectorAll("[data-line]").forEach(function (button) {
      button.addEventListener("click", function () {
        focusLine(Number(button.getAttribute("data-line")));
      });
    });
  }

  function renderBlocks(blocks) {
    if (nativeShell.workspaceEnabled) return;
    if (!blocks.length) {
      blocksPanel.innerHTML = '<div class="block-empty">' + emptyNavigationText("blocks") + "</div>";
      return;
    }
    blocksPanel.innerHTML = blocks.map(function (block) {
      return "<button class=\"block-item\" data-line=\"" + block.line + "\"><span class=\"block-text\">" +
        escapeHtml(block.text || block.type) + "</span><span class=\"block-type\">" + escapeHtml(block.type) +
        "</span></button>";
    }).join("");
    blocksPanel.querySelectorAll("[data-line]").forEach(function (button) {
      button.addEventListener("click", function () {
        focusLine(Number(button.getAttribute("data-line")));
      });
    });
  }

  function renderMeta(frontmatter) {
    if (nativeShell.inspectorSummaryEnabled) scheduleNativeShellSync();
    if (!frontmatter || !Object.keys(frontmatter.entries).length) {
      metaPanel.innerHTML = "<div class=\"muted-line\">" + escapeHtml(metadataEmptyText()) + "</div>";
      return;
    }
    metaPanel.innerHTML = Object.keys(frontmatter.entries).map(function (key) {
      return "<div class=\"meta-row\"><span class=\"meta-key\">" + escapeHtml(key) + "</span><span class=\"meta-value\">" +
        escapeHtml(frontmatter.entries[key]) + "</span></div>";
    }).join("");
  }

  function renderReferences(parsed) {
    var isZh = getUiLanguage() === "zh-CN";
    parsed = parsed || {};
    var referenceDefinitions = parsed.referenceDefinitions || [];
    var footnotes = parsed.footnotes || {};
    var footnoteDefinitions = parsed.footnoteDefinitions || {};
    var rows = [];
    referenceDefinitions.forEach(function (definition) {
      rows.push({
        key: "ref:" + definition.id,
        value: definition.href,
        line: definition.start,
      });
    });
    Object.keys(footnotes).forEach(function (key) {
      var definition = footnoteDefinitions[key];
      rows.push({
        key: "fn:" + key,
        value: footnotes[key],
        line: definition && typeof definition.start === "number" ? definition.start : null,
      });
    });
    if (!rows.length) {
      referencePanel.innerHTML = "<div class=\"muted-line\">" + (isZh ? "暂无引用" : "No references") + "</div>";
      return;
    }
    referencePanel.innerHTML = rows.map(function (row) {
      return "<button class=\"reference-row\" type=\"button\"" +
        (typeof row.line === "number" ? " data-line=\"" + row.line + "\"" : "") +
        "><span class=\"reference-key\">" + escapeHtml(row.key) + "</span><span class=\"reference-value\">" +
        escapeHtml(row.value) + "</span></button>";
    }).join("");
    referencePanel.querySelectorAll("[data-line]").forEach(function (button) {
      button.addEventListener("click", function () {
        focusLine(Number(button.getAttribute("data-line")));
      });
    });
  }

  function normalizeRecentDocuments(items) {
    var seen = {};
    return (items || []).filter(function (item) {
      var token = item && String(item.token || "");
      var fileName = item && String(item.fileName || "");
      if (!token || !fileName || seen[token]) return false;
      seen[token] = true;
      return true;
    }).slice(0, RECENT_LIMIT).map(function (item) {
      return {
        fileName: String(item.fileName || ""),
        token: String(item.token || ""),
        openedAt: Number(item.openedAt) || Date.now(),
      };
    });
  }

  function addRecentDocument(fileName, token) {
    refreshWindowRecents();
    if (!fileName || !token) return;
    if (state.settings && state.settings.recordHistory === false) return;
    var next = {
      fileName: fileName,
      token: token,
      openedAt: Date.now(),
    };
    state.recentDocuments = [next].concat(state.recentDocuments.filter(function (item) {
      return item.token !== token && item.fileName !== fileName;
    })).slice(0, RECENT_LIMIT);
    renderRecentDocuments();
  }

  function renderRecentDocuments() {
    if (!recentPanel) return;
    if (nativeShell.inspectorSummaryEnabled) scheduleNativeShellSync();
    var isZh = getUiLanguage() === "zh-CN";
    if (recentClearBtn) recentClearBtn.disabled = !state.recentDocuments.length;
    if (!state.recentDocuments.length) {
      recentPanel.innerHTML = "<div class=\"muted-line\">" + escapeHtml(recentEmptyText()) + "</div>";
      return;
    }
    var removeTitle = isZh ? "从最近文件中移除" : "Remove from recent files";
    recentPanel.innerHTML = state.recentDocuments.map(function (item, index) {
      return "<div class=\"recent-row\">" +
        "<button class=\"recent-open\" type=\"button\" data-recent-index=\"" + index + "\">" +
        "<span class=\"recent-name\">" + escapeHtml(item.fileName) + "</span>" +
        "<span class=\"recent-time\">" + escapeHtml(formatRecentTime(item.openedAt)) + "</span>" +
        "</button>" +
        "<button class=\"recent-remove\" type=\"button\" data-recent-remove=\"" + index + "\" title=\"" + escapeAttr(removeTitle) + "\" aria-label=\"" + escapeAttr(recentRemoveText(item.fileName)) + "\"><span class=\"mdl2\" aria-hidden=\"true\">&#xE711;</span></button>" +
        "</div>";
    }).join("");
    recentPanel.querySelectorAll("[data-recent-index]").forEach(function (button) {
      button.addEventListener("click", function () {
        openRecentDocument(Number(button.getAttribute("data-recent-index")));
      });
    });
    recentPanel.querySelectorAll("[data-recent-remove]").forEach(function (button) {
      button.addEventListener("click", function () {
        removeRecentDocument(Number(button.getAttribute("data-recent-remove")));
      });
    });
  }

  function formatRecentTime(value) {
    var date = new Date(Number(value) || Date.now());
    if (isNaN(date.getTime())) return "";
    return String(date.getMonth() + 1) + "/" + String(date.getDate());
  }

  function recentEmptyText() {
    return getUiLanguage() === "zh-CN" ? "暂无最近文件" : "No recent files";
  }

  function recentRemoveText(name) {
    return getUiLanguage() === "zh-CN" ? "从最近文件中移除 " + name : "Remove " + name + " from recent files";
  }

  function metadataEmptyText() {
    return getUiLanguage() === "zh-CN" ? "暂无 Frontmatter" : "No frontmatter";
  }

  function buildNativeInspectorSummary() {
    if (!nativeShell.inspectorSummaryEnabled || nativeInspectorView !== "summary" || !sidePanelVisible("inspector")) return null;
    var sidebar = document.getElementById("inspectorSidebar");
    var bounds = sidebar.getBoundingClientRect();
    var narrow = document.documentElement.getAttribute("data-narrow") === "true";
    if (!narrow && bounds.right <= bounds.left) return null;
    var frontmatter = state.lastParse && state.lastParse.frontmatter;
    var entries = frontmatter && frontmatter.entries || {};
    return {
      version: 1,
      narrow: narrow,
      width: Math.max(0, bounds.right - bounds.left),
      top: Math.max(0, bounds.top),
      language: getUiLanguage(),
      toggleOnLabel: uiDialogText("toggleOn"),
      toggleOffLabel: uiDialogText("toggleOff"),
      dark: effectiveTheme() === "night",
      palette: readNativeThemePalette(),
      recentLabel: uiMarkupText("panel.recent"),
      recentEmpty: recentEmptyText(),
      clearLabel: recentClearBtn.getAttribute("aria-label"),
      closeLabel: document.getElementById("aboutCloseBtn").textContent.trim(),
      openLabel: contextText("open"),
      copyNameLabel: contextText("copyName"),
      copyValueLabel: contextText("copyValue"),
      copyFieldLabel: contextText("copyField"),
      items: state.recentDocuments.map(function (item) {
        return {
          key: item.token,
          name: item.fileName,
          date: formatRecentTime(item.openedAt),
          removeLabel: recentRemoveText(item.fileName),
        };
      }),
      metadataLabel: uiMarkupText("panel.metadata"),
      metadataEmpty: metadataEmptyText(),
      fields: Object.keys(entries).map(function (key) { return { key: key, value: String(entries[key]) }; }),
      searchLabel: uiMarkupText("panel.search"),
      referencesLabel: uiMarkupText("panel.references"),
    };
  }

  function buildNativeInspectorDetail() {
    if (!nativeShell.workspaceEnabled || !nativeShell.inspectorSummaryEnabled || nativeInspectorView !== "delegated" || !sidePanelVisible("inspector")) return null;
    var panel = document.getElementById("inspectorSidebar");
    var bounds = panel.getBoundingClientRect();
    return {
      visible: true, width: bounds.width, top: Math.max(0, bounds.top),
      narrow: document.documentElement.getAttribute("data-narrow") === "true",
      jumpLabel: contextText("jumpTo"),
      copyLabel: contextText("copyText"),
      recent: uiMarkupText("panel.recent"), references: uiMarkupText("panel.references"),
      search: searchInput.placeholder, replace: replaceInput.placeholder,
      matchCase: searchCaseToggle.parentNode.title, wholeWord: searchWholeWordToggle.parentNode.title,
      regex: searchRegexToggle.parentNode.title, status: matchStatus.textContent,
      matchCount: state.matches ? state.matches.length : 0,
      hasError: Boolean(createSearchPattern(searchInput.value).error),
      prev: document.getElementById("prevMatchBtn").textContent,
      next: document.getElementById("nextMatchBtn").textContent,
      replaceOne: document.getElementById("replaceBtn").textContent,
      replaceAll: document.getElementById("replaceAllBtn").textContent,
      query: searchInput.value, replacement: replaceInput.value, options: getSearchOptions(),
      readOnly: state.mode === "read",
      referencesEmpty: referencePanel.querySelector(".muted-line") ? referencePanel.textContent : "",
      rows: Array.prototype.map.call(referencePanel.querySelectorAll(".reference-row"), function (row) {
        return { line: row.getAttribute("data-line") || "", label: row.textContent };
      })
    };
  }

  function executeNativeInspectorDetail(action, query, replacement, flags, line) {
    if (nativeEditorBlocked() || !sidePanelVisible("inspector") || nativeInspectorView !== "delegated") return "false";
    if (action === "recent") {
      nativeInspectorView = "summary";
      applySidePanelVisibility();
    } else if (action === "reference") {
      if (!/^\d+$/.test(line)) return "false";
      focusLine(Number(line));
    } else if (action === "close") {
      setSidePanelOpen("inspector", false);
    } else {
      var options = getSearchOptions();
      var caseSensitive = flags.charAt(0) === "1";
      var wholeWord = flags.charAt(1) === "1";
      var regex = flags.charAt(2) === "1";
      var changed = searchInput.value !== query || options.caseSensitive !== caseSensitive ||
        options.wholeWord !== wholeWord || options.regex !== regex;
      searchInput.value = query;
      replaceInput.value = replacement;
      searchCaseToggle.checked = caseSensitive;
      searchWholeWordToggle.checked = wholeWord;
      searchRegexToggle.checked = regex;
      if (changed) updateSearch(false);
      if (action === "prev" || action === "next") jumpMatch(action === "prev" ? -1 : 1);
      else if (action === "replaceOne" && state.mode !== "read") replaceActiveMatch();
      else if (action === "replaceAll" && state.mode !== "read") replaceAllMatches();
    }
    scheduleNativeShellSync();
    return "true";
  }

  function executeInspectorSummaryAction(id, value) {
    if (!nativeShell.inspectorSummaryEnabled || nativeInspectorView !== "summary" || !sidePanelVisible("inspector") || nativeEditorBlocked()) return "false";
    if (id === "open" || id === "remove") {
      var index = state.recentDocuments.findIndex(function (item) { return item.token === value; });
      if (index < 0) return "false";
      if (id === "open") openRecentDocument(index);
      else removeRecentDocument(index);
    } else if (value !== "") {
      return "false";
    } else if (id === "clear") {
      if (!clearRecentDocuments()) return "false";
    } else if (id === "search") {
      focusSearch();
    } else if (id === "references") {
      nativeInspectorView = "delegated";
      setSidePanelOpen("inspector", true);
      if (nativeShell.workspaceEnabled) callNativeBridge("focusNativeInspectorDetail", { field: "references" }).catch(function () {});
      else window.setTimeout(function () {
        if (nativeInspectorView === "delegated" && sidePanelVisible("inspector")) {
          (referencePanel.querySelector("button, a[href]") || referencePanel).focus();
          referencePanel.scrollIntoView(false);
        }
      }, 0);
    } else if (id === "close") {
      setSidePanelOpen("inspector", false);
    } else return "false";
    return "true";
  }

  function removeRecentDocument(index) {
    if (index < 0 || index >= state.recentDocuments.length) return;
    var item = state.recentDocuments[index];
    state.recentDocuments.splice(index, 1);
    renderRecentDocuments();
    saveNow();
    setSaveStatus("recentRemoved");
    if (hasNativeBridge() && item && item.token) {
      callNativeBridge("removeRecentMarkdown", { token: item.token }).catch(function () {
        setSaveStatus("recentTokenRemoveFailed");
      });
    }
  }

  function clearRecentDocuments() {
    if (!state.recentDocuments.length) return false;
    state.recentDocuments = [];
    renderRecentDocuments();
    saveNow();
    setSaveStatus("recentCleared");
    clearNativeRecentDocuments();
    return true;
  }

  function openRecentDocument(index) {
    var item = state.recentDocuments[index];
    if (!item) return;
      if (!hasNativeBridge()) {
        setSaveStatus("recentRequiresUwp");
        return;
      }
      var request = { token: item.token };
      if (multiWindow) request.newWindow = true;
      return callNativeBridge("openRecentMarkdown", request).then(function (result) {
        if (!result || result.canceled || result.openedInWindow) return;
        return applyImportedMarkdown(result.markdown || "", result.fileName || item.fileName, {
          token: result.token || item.token,
          requestId: result.requestId || "",
        });
      }).catch(function (error) {
        setSaveStatus("recentOpenFailed", error.message);
      });
  }

  // Discard the in-memory buffer and re-read the bound file: recovery for
  // drafts saved by older renderers (e.g. pre-bracket-math corruption). When
  // the host has no live binding (fresh launch), use the token recorded with
  // the recovered draft. File names alone cannot identify a disk document.
  function reloadFromDisk() {
    if (!hasNativeBridge()) {
      setSaveStatus("reloadRequiresUwp");
      return;
    }
    if (!state.currentFileName) {
      setSaveStatus("reloadNoFile");
      return;
    }
    var token = state.nativeFileToken || state.reloadFileToken;
    var request = token
        ? callNativeBridge("openRecentMarkdown", { token: token })
        : callNativeBridge("reloadCurrentMarkdown", {});
      return request.then(function (result) {
        if (!result || result.canceled || result.available === false) {
          setSaveStatus("reloadNoFile");
          return;
        }
        return applyImportedMarkdown(result.markdown || "", result.fileName || state.currentFileName, {
          token: result.token || token || "",
          requestId: result.requestId || "",
        });
      }).catch(function (error) {
        setSaveStatus("reloadFailed", error.message);
      });
  }

  function withSourceLine(html, lineNumber, type) {
    var doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    var element = doc.body.firstElementChild;
    if (!element) {
      return "<div data-md-line=\"" + Number(lineNumber || 0) + "\" data-md-block-type=\"" + escapeAttr(type || "block") + "\">" + html + "</div>";
    }
    element.setAttribute("data-md-line", String(Number(lineNumber || 0)));
    element.setAttribute("data-md-block-type", type || "block");
    return element.outerHTML;
  }

  function updateStats() {
    var stats = countDocumentStats(input.value);
    var isZh = getUiLanguage() === "zh-CN";
    wordCount.textContent = stats.words + (isZh ? " 字" : " words");
    charCount.textContent = stats.characters + (isZh ? " 字符" : " chars");
    readTime.textContent = stats.readMinutes + (isZh ? " 分钟" : " min");
    scheduleNativeShellSync();
  }

  function countDocumentStats(markdown) {
    var text = stripMarkdown(markdown);
    var cjkMatches = text.match(/[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g) || [];
    var withoutCjk = text.replace(/[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g, " ");
    var latinMatches = withoutCjk.match(/[A-Za-z0-9]+(?:[.'_-][A-Za-z0-9]+)*/g) || [];
    var words = latinMatches.length + cjkMatches.length;
    return {
      words: words,
      characters: String(markdown || "").length,
      readMinutes: Math.max(1, Math.ceil(words / clampNumber(state.settings && state.settings.readingWpm, 60, 1200, 382))),
      latinWords: latinMatches.length,
      cjkCharacters: cjkMatches.length,
    };
  }

  function formatSelectionCursor(stats) {
    if (getUiLanguage() === "zh-CN") {
      return "已选 " + stats.words + " 字，" + stats.characters + " 字符";
    }
    return "Sel " + stats.words + " words, " + stats.characters + " chars";
  }

  function formatLineColumnCursor(lineNum, colNum) {
    if (getUiLanguage() === "zh-CN") {
      return lineNum == null ? ("第 " + colNum + " 列") : ("第 " + lineNum + " 行，第 " + colNum + " 列");
    }
    return lineNum == null ? ("Col " + colNum) : ("Ln " + lineNum + ", Col " + colNum);
  }

  function updateCursor(preferSource) {
    try {
      if (!preferSource && (state.mode === "write" || state.mode === "read") && document.activeElement !== input) {
        var selection = window.getSelection();
        if (selection && selection.rangeCount) {
          var range = selection.getRangeAt(0);
          if (preview.contains(range.commonAncestorContainer) || preview.contains(range.startContainer)) {
            if (!selection.isCollapsed) {
              var visStats = countDocumentStats(selection.toString());
              cursorState.textContent = formatSelectionCursor(visStats);
              return;
            }
            var startEl = range.startContainer.nodeType === Node.ELEMENT_NODE
              ? range.startContainer
              : range.startContainer.parentElement;
            var block = startEl && startEl.closest ? startEl.closest("[data-md-line]") : null;
            if (block && preview.contains(block)) {
              var lineIdx = Number(block.getAttribute("data-md-line") || 0);
              var colNum = caretTextOffsetIn(block) + 1;
              cursorState.textContent = formatLineColumnCursor(lineIdx + 1, colNum);
              markSourceLine(lineIdx);
              return;
            }
            // Newly inserted paragraphs have no source line until they contain
            // Markdown. Keep their visible activity independent of source maps.
            var visualBlock = getVisualBlockFromSelection();
            if (visualBlock) {
              preview.querySelectorAll(".is-source-active").forEach(function (node) { node.classList.remove("is-source-active"); });
              visualBlock.classList.add("is-source-active");
              cursorState.textContent = formatLineColumnCursor(null, caretTextOffsetIn(visualBlock) + 1);
              return;
            }
          }
        }
        if (!input.selectionStart && input.selectionEnd === input.selectionStart) {
          cursorState.textContent = formatLineColumnCursor(1, 1);
          return;
        }
      }
      var start = input.selectionStart;
      var end = input.selectionEnd;
      var before = input.value.slice(0, start);
      var lines = before.split("\n");
      if (end > start) {
        var selectedStats = countDocumentStats(input.value.slice(start, end));
        cursorState.textContent = formatSelectionCursor(selectedStats);
        if (state.mode !== "write" && sourceRefreshTimer === null) {
          markSourceLine(lines.length - 1);
        }
        return;
      }
      cursorState.textContent = formatLineColumnCursor(lines.length, lines[lines.length - 1].length);
      if (state.mode !== "write" && sourceRefreshTimer === null) {
        markSourceLine(lines.length - 1);
      }
    } finally {
      scheduleNativeShellSync();
    }
  }

  function updateSelectionTools() {
    inlineToolbar.classList.toggle("hidden", input.selectionStart === input.selectionEnd);
  }

  function getVisualSelectionRange() {
    var selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
    var range = selection.getRangeAt(0);
    if (!preview.contains(range.commonAncestorContainer)) return null;
    if (range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE) {
      var element = range.commonAncestorContainer;
      if (element.closest && element.closest("pre, table, .md-math, .inline-math, kbd, .md-frontmatter, .md-footnotes")) return null;
    } else {
      var parent = range.commonAncestorContainer.parentElement;
      if (parent && parent.closest("pre, table, .md-math, .inline-math, kbd, .md-frontmatter, .md-footnotes")) return null;
    }
    return range;
  }

  function executeNativeInlineToolbarAction(action) {
    if (!nativeShell.enabled || nativeEditorBlocked() || state.mode !== "write") return "false";
    var saved = nativeShell.inlineSelection;
    if (saved && saved.epoch === state.documentEpoch && saved.visual) {
      preview.focus();
      window.EditorCore.selection.restore(preview, saved.visual, true);
      state.visualSelectionRange = getVisualSelectionRange();
    }
    if (!state.visualSelectionRange) {
      hideVisualInlineToolbar();
      return "false";
    }
    runVisualInlineAction(String(action || ""));
    scheduleNativeShellSync();
    return "true";
  }

  function updateVisualInlineToolbar() {
    if (state.sourceBlock || state.sourceInline) {
      hideVisualInlineToolbar();
      return;
    }
    if (state.mode !== "write" || (!nativeShell.enabled && visualInlineToolbar.matches(":hover"))) return;
    var range = getVisualSelectionRange();
    if (!range) {
      hideVisualInlineToolbar();
      return;
    }
    state.visualSelectionRange = range.cloneRange();
    if (nativeShell.enabled) {
      visualInlineToolbar.classList.add("hidden");
      nativeShell.inlineSelection = { epoch: state.documentEpoch, visual: window.EditorCore.selection.capture(preview) };
      var rect = range.getBoundingClientRect();
      var actionIds = ["bold", "italic", "strike", "code", "mark", "link"];
      var items = actionIds.map(function (id) {
        var cmd = commandById(id);
        return {
          id: id,
          label: cmd ? commandLabel(cmd) : id,
          shortcut: cmd ? commandShortcutText(cmd) : "",
          icon: MENU_GLYPHS[id] || ""
        };
      });
      var nextKey = [
        Math.round(rect.left), Math.round(rect.top), Math.round(rect.right), Math.round(rect.bottom),
        Math.round(window.innerWidth), Math.round(window.innerHeight),
        effectiveTheme(), getUiLanguage()
      ].join("|");
      if (!nativeShell.inlineToolbarVisible || nativeShell.inlineToolbarKey !== nextKey) {
        nativeShell.inlineToolbarVisible = true;
        nativeShell.inlineToolbarKey = nextKey;
        callNativeBridge("updateNativeInlineToolbar", {
          visible: true,
          left: Number(rect.left) || 0,
          top: Number(rect.top) || 0,
          right: Number(rect.right) || 0,
          bottom: Number(rect.bottom) || 0,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          dark: effectiveTheme() === "night",
          items: items
        }).catch(function () {});
      }
    } else {
      positionVisualInlineToolbar(range);
      visualInlineToolbar.classList.remove("hidden");
    }
    hideVisualBlockToolbar();
    hideVisualTableToolbar();
    hideVisualWikiPopover();
    hideVisualKbdPopover();
    hideVisualFrontmatterPopover();
    hideVisualFootnotePopover();
    hideVisualCalloutPopover();
    hideVisualImagePopover();
    hideVisualCodeToolbar();
    hideVisualMathPopover();
  }

  function positionVisualInlineToolbar(range) {
    var pane = preview.parentElement;
    var rangeRect = range.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualInlineToolbar.offsetWidth || 270;
    var left = Math.max(8, Math.min(paneRect.width - width - 8, rangeRect.left - paneRect.left + (rangeRect.width / 2) - (width / 2)));
    var top = rangeRect.top - paneRect.top + pane.scrollTop - 42;
    if (top < pane.scrollTop + 8) top = rangeRect.bottom - paneRect.top + pane.scrollTop + 8;
    visualInlineToolbar.style.left = left + "px";
    visualInlineToolbar.style.top = Math.max(8, top) + "px";
  }

  function hideVisualInlineToolbar() {
    visualInlineToolbar.classList.add("hidden");
    state.visualSelectionRange = null;
    nativeShell.inlineSelection = null;
    if (nativeShell.inlineToolbarVisible) {
      nativeShell.inlineToolbarVisible = false;
      nativeShell.inlineToolbarKey = "";
      if (nativeShell.enabled) {
        callNativeBridge("updateNativeInlineToolbar", { visible: false }).catch(function () {});
      }
    }
  }

  function restoreVisualSelection() {
    var range = state.visualSelectionRange;
    if (!range) return false;
    var selection = window.getSelection();
    if (!selection) return false;
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  }

  function handleVisualInlineAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-visual-inline]") : null;
    if (!button) return;
    event.preventDefault();
    var action = button.getAttribute("data-visual-inline");
    runVisualInlineAction(action);
  }

  function runVisualInlineAction(action) {
    if (!restoreVisualSelection()) return;
    preview.focus();
    if (action === "bold") {
      document.execCommand("bold");
    } else if (action === "italic") {
      document.execCommand("italic");
    } else if (action === "strike") {
      document.execCommand("strikeThrough");
    } else if (action === "code") {
      wrapVisualSelection("code");
    } else if (action === "mark") {
      wrapVisualSelection("mark");
    } else if (action === "link") {
      var capturedLinkRange = state.visualSelectionRange ? state.visualSelectionRange.cloneRange() : null;
      showPromptDialog(uiDialogText("linkPrompt"), "https://", uiDialogText("titleLink")).then(function (href) {
        if (!href) return;
        preview.focus();
        if (capturedLinkRange && preview.contains(capturedLinkRange.commonAncestorContainer)) {
          var sel = window.getSelection();
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(capturedLinkRange);
          }
        }
        document.execCommand("createLink", false, href);
        syncAndRefreshPreview();
        setSaveStatus("edited");
        flushHistory("visual-inline");
        hideVisualInlineToolbar();
      });
      return;
    }
    syncAndRefreshPreview();
    setSaveStatus("edited");
    flushHistory("visual-inline");
    hideVisualInlineToolbar();
  }

  function wrapVisualSelection(tagName) {
    var selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
    var range = selection.getRangeAt(0);
    var wrapper = document.createElement(tagName);
    try {
      wrapper.appendChild(range.extractContents());
      range.insertNode(wrapper);
      selection.removeAllRanges();
      var next = document.createRange();
      next.selectNodeContents(wrapper);
      selection.addRange(next);
    } catch (error) {
      wrapper.textContent = range.toString();
      range.deleteContents();
      range.insertNode(wrapper);
    }
  }

  var READ_MODE_BLOCKED_COMMANDS = {
    undo: true, redo: true, pastePlainText: true,
    bold: true, italic: true, strike: true, code: true, mark: true, underline: true,
    superscript: true, subscript: true, inlineMath: true, clearFormat: true, comment: true,
    link: true, image: true, paragraph: true,
    h1: true, h2: true, h3: true, h4: true, h5: true, h6: true,
    headingLevelUp: true, headingLevelDown: true,
    quote: true, bullet: true, ordered: true, task: true, toggleTaskStatus: true,
    indentLines: true, outdentLines: true,
    table: true, codeblock: true, mathblock: true, callout: true, footnote: true, frontmatter: true, hr: true,
    moveUp: true, moveDown: true, duplicate: true, deleteBlock: true, insertToc: true
  };

  function dispatchCommand(id, restoreFocus) {
    closeMenusExcept();
    closeMenuBarMenus();
    if (state.mode === "read" && READ_MODE_BLOCKED_COMMANDS[id]) {
      return;
    }
    if (id === "image") return insertImage();
    if (id === "undo" || id === "redo") {
      var historyCommand = commands.find(function (item) { return item.id === id; });
      if (historyCommand) historyCommand.run();
      if (restoreFocus !== false && state.mode === "write") preview.focus();
      return;
    }
    if (state.mode === "write" && runVisualCommand(id)) {
      if (restoreFocus !== false && !modalFrames.length) preview.focus();
      return;
    }
    var command = commands.find(function (item) { return item.id === id; });
    if (command) {
      command.run();
      if (restoreFocus === false || nativeEditorBlocked()) return;
      if (state.mode === "write") {
        preview.focus();
      } else {
        input.focus();
      }
    }
  }

  function ensureVisualSelectionRange() {
    var selection = window.getSelection();
    if (selection && selection.rangeCount) {
      var activeRange = selection.getRangeAt(0);
      if (preview.contains(activeRange.commonAncestorContainer) || preview.contains(activeRange.startContainer)) {
        return activeRange;
      }
    }
    if (state.visualSelectionRange && preview.contains(state.visualSelectionRange.commonAncestorContainer)) {
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(state.visualSelectionRange);
        return selection.getRangeAt(0);
      }
    }
    var target = state.visualBlock && preview.contains(state.visualBlock) ? state.visualBlock : preview.querySelector("[data-md-line]");
    if (!target) {
      target = makeVisualElement("p", "");
      preview.appendChild(target);
    }
    focusVisualBlock(target);
    selection = window.getSelection();
    return selection && selection.rangeCount ? selection.getRangeAt(0) : null;
  }

  function unwrapVisualInlineNode(el) {
    if (!el || !el.parentNode) return null;
    var parent = el.parentNode;
    var firstMoved = null;
    var lastMoved = null;
    while (el.firstChild) {
      var child = el.firstChild;
      if (!firstMoved) firstMoved = child;
      lastMoved = child;
      parent.insertBefore(child, el);
    }
    parent.removeChild(el);
    return { first: firstMoved, last: lastMoved, parent: parent };
  }

  function applyVisualInlineTag(tagName, placeholder) {
    preview.focus();
    var range = ensureVisualSelectionRange();
    if (!range) return false;
    var startEl = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement;
    if (startEl && startEl.closest && startEl.closest("pre")) return true;
    var existing = startEl && startEl.closest ? startEl.closest(tagName) : null;
    if (existing && !preview.contains(existing)) existing = null;
    if (tagName === "code" && existing && existing.closest && existing.closest("pre")) existing = null;
    if (tagName === "sup" && existing && (existing.hasAttribute("data-md-footnote-ref") || existing.hasAttribute("data-md-inline-footnote"))) existing = null;
    var selection = window.getSelection();
    if (existing) {
      var unwrapped = unwrapVisualInlineNode(existing);
      if (selection && unwrapped && unwrapped.first && unwrapped.last) {
        var restored = document.createRange();
        restored.setStartBefore(unwrapped.first);
        restored.setEndAfter(unwrapped.last);
        selection.removeAllRanges();
        selection.addRange(restored);
      }
    } else {
      var wrapper = document.createElement(tagName);
      if (tagName === "sup" && !(state.settings && state.settings.syntaxSuperscript)) {
        wrapper.setAttribute("data-md-html-inline", "sup");
      } else if (tagName === "sub" && !(state.settings && state.settings.syntaxSubscript)) {
        wrapper.setAttribute("data-md-html-inline", "sub");
      }
      if (range.collapsed) {
        wrapper.textContent = placeholder;
        range.insertNode(wrapper);
      } else {
        try {
          wrapper.appendChild(range.extractContents());
          range.insertNode(wrapper);
        } catch (error) {
          wrapper.textContent = range.toString() || placeholder;
          range.deleteContents();
          range.insertNode(wrapper);
        }
      }
      if (selection) {
        var next = document.createRange();
        next.selectNodeContents(wrapper);
        selection.removeAllRanges();
        selection.addRange(next);
      }
    }
    syncAndRefreshPreview({ forceSerialize: true });
    setSaveStatus("edited");
    flushHistory("visual-command");
    return true;
  }

  function insertVisualInlineMath() {
    preview.focus();
    var range = ensureVisualSelectionRange();
    if (!range) return false;
    var tex = range.collapsed ? "LaTeX" : (range.toString() || "LaTeX").replace(/\r?\n+/g, " ").trim();
    var code = document.createElement("code");
    code.className = "inline-math";
    code.setAttribute("data-md-inline-math", tex);
    code.textContent = tex;
    range.deleteContents();
    range.insertNode(code);
    var selection = window.getSelection();
    if (selection) {
      var after = document.createRange();
      after.setStartAfter(code);
      after.collapse(true);
      selection.removeAllRanges();
      selection.addRange(after);
    }
    syncAndRefreshPreview({ forceSerialize: true, replacePreview: true });
    setSaveStatus("edited");
    flushHistory("visual-command");
    return true;
  }

  function clearVisualFormatting() {
    preview.focus();
    var range = ensureVisualSelectionRange();
    if (!range) return false;
    var block = (range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement);
    block = block && block.closest ? block.closest("[data-md-line]") : null;
    document.execCommand("removeFormat", false, null);
    var root = block && preview.contains(block) ? block : preview;
    var nodes = Array.prototype.slice.call(root.querySelectorAll("strong, b, em, i, del, s, mark, u, sub, sup, a, code"));
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      if (!preview.contains(el)) continue;
      if (el.closest("pre, .inline-math, .md-frontmatter, .md-footnotes")) continue;
      if (el.tagName.toLowerCase() === "sup" && (el.hasAttribute("data-md-footnote-ref") || el.hasAttribute("data-md-inline-footnote"))) continue;
      var elRange = document.createRange();
      try {
        elRange.selectNodeContents(el);
        var overlaps = elRange.compareBoundaryPoints(Range.END_TO_START, range) < 0 &&
          elRange.compareBoundaryPoints(Range.START_TO_END, range) > 0;
        var touches = range.collapsed && (el === range.startContainer || el.contains(range.startContainer));
        if (overlaps || touches) {
          unwrapVisualInlineNode(el);
        }
      } catch (error) {
        if (el.contains(range.startContainer)) unwrapVisualInlineNode(el);
      }
    }
    syncAndRefreshPreview({ forceSerialize: true });
    setSaveStatus("edited");
    flushHistory("visual-command");
    return true;
  }

  function topLevelPreviewBlock(node) {
    var cur = node && node.nodeType === Node.ELEMENT_NODE ? node : (node ? node.parentElement : null);
    while (cur && cur.parentElement !== preview) {
      cur = cur.parentElement;
    }
    return cur && cur.parentElement === preview ? cur : null;
  }

  function insertVisualBlockNode(next, activeNode, reason) {
    var block = topLevelPreviewBlock(activeNode || state.visualBlock || getVisualBlockFromSelection());
    if (block && /^(P|DIV)$/i.test(block.tagName) && !String(block.textContent || "").trim()) {
      block.parentNode.replaceChild(next, block);
    } else if (block && block.nextSibling) {
      preview.insertBefore(next, block.nextSibling);
    } else {
      preview.appendChild(next);
    }
    var childIndex = Array.prototype.indexOf.call(preview.children, next);
    syncAndRefreshPreview({ forceSerialize: true, replacePreview: true });
    var landed = preview.children[childIndex] || preview.lastElementChild;
    if (landed) focusVisualBlock(landed);
    setSaveStatus("edited");
    flushHistory(reason || "visual-block");
    return true;
  }

  function runSourceCommandFromVisual(id, rangeEnd) {
    var visualRangeBlock = getVisualBlockFromSelection();
    var activeBlock = visualRangeBlock || (state.visualBlock && preview.contains(state.visualBlock) ? state.visualBlock : null);
    if (document.activeElement === input || (!visualRangeBlock && !activeBlock)) {
      return false;
    }
    var sourceBlock = activeBlock.closest("[data-md-line]");
    var lineIndex = Number(sourceBlock ? sourceBlock.getAttribute("data-md-line") : 0);
    syncMarkdownFromPreview(true);
    var lines = input.value.split("\n");
    var targetIdx = Math.max(0, Math.min(lines.length - 1, lineIndex));
    var lineStart = 0;
    for (var li = 0; li < targetIdx; li += 1) lineStart += lines[li].length + 1;
    var lineEnd = lineStart + (lines[targetIdx] ? lines[targetIdx].length : 0);
    if (id === "comment") {
      input.setSelectionRange(lineStart, lineEnd);
    } else if (rangeEnd) {
      input.setSelectionRange(lineEnd, lineEnd);
    } else {
      input.setSelectionRange(lineStart, lineStart);
    }
    var command = commands.find(function (item) { return item.id === id; });
    if (command) command.run();
    state.mode = "write";
    applyShellState();
    if (id === "copyToc") {
      preview.focus();
      return true;
    }
    updateAll();
    var fresh = findPreviewBlockForLine(targetIdx);
    if (fresh && preview.contains(fresh)) {
      placeCaretAtTextOffset(fresh, 0);
      state.visualBlock = fresh;
    }
    preview.focus();
    updateCursor();
    return true;
  }

  function runVisualCommand(id) {
    if (state.sourceInline) commitSourceInline();
    if (state.sourceBlock) transitionSourceView(null);
    var blockMap = {
      paragraph: "p",
      h1: "h1",
      h2: "h2",
      h3: "h3",
      h4: "h4",
      h5: "h5",
      h6: "h6",
    };
    if (id === "bold") return execVisual("bold");
    if (id === "italic") return execVisual("italic");
    if (id === "strike") return execVisual("strikeThrough");
    if (id === "bullet") return execVisual("insertUnorderedList");
    if (id === "ordered") return execVisual("insertOrderedList");
    if (id === "quote") return execVisual("formatBlock", "blockquote");
    if (blockMap[id]) return execVisual("formatBlock", blockMap[id]);
    if (id === "code") return applyVisualInlineTag("code", "code");
    if (id === "mark") return applyVisualInlineTag("mark", "text");
    if (id === "underline") return applyVisualInlineTag("u", "text");
    if (id === "superscript") return applyVisualInlineTag("sup", "2");
    if (id === "subscript") return applyVisualInlineTag("sub", "2");
    if (id === "inlineMath") return insertVisualInlineMath();
    if (id === "clearFormat") return clearVisualFormatting();
    if (id === "indentLines" || id === "outdentLines") {
      if (handleVisualListIndent(id === "outdentLines")) return true;
      return runSourceCommandFromVisual(id);
    }
    if (id === "moveUp" || id === "moveDown" || id === "duplicate" || id === "deleteBlock") {
      var block = state.visualBlock || getVisualBlockFromSelection();
      if (block && preview.contains(block)) {
        runVisualBlockAction({
          moveUp: "up",
          moveDown: "down",
          duplicate: "duplicate",
          deleteBlock: "delete",
        }[id], block);
        return true;
      }
      return runSourceCommandFromVisual(id);
    }
    if (id === "link") {
      var capturedRange = ensureVisualSelectionRange();
      var savedRange = capturedRange ? capturedRange.cloneRange() : null;
      showPromptDialog(uiDialogText("linkPrompt"), "https://", uiDialogText("titleLink")).then(function (url) {
        if (!url) return true;
        preview.focus();
        var selection = window.getSelection();
        if (savedRange && preview.contains(savedRange.commonAncestorContainer) && selection) {
          selection.removeAllRanges();
          selection.addRange(savedRange);
        }
        var active = selection && selection.rangeCount ? selection.getRangeAt(0) : null;
        if (active && active.collapsed) {
          var anchor = document.createElement("a");
          anchor.setAttribute("href", url);
          anchor.textContent = "link";
          active.insertNode(anchor);
          var linkSel = document.createRange();
          linkSel.selectNodeContents(anchor);
          selection.removeAllRanges();
          selection.addRange(linkSel);
        } else {
          document.execCommand("createLink", false, url);
        }
        syncAndRefreshPreview({ forceSerialize: true });
        setSaveStatus("edited");
        flushHistory("visual-link");
        return true;
      });
      return true;
    }
    if (id === "table") {
      return insertVisualBlockNode(createVisualBlock("table"), null, "visual-table");
    }
    if (id === "codeblock") {
      var settings = state.settings || {};
      var autoLang = settings.autoLangWhen !== "never" && settings.defaultCodeLang ? settings.defaultCodeLang : "text";
      return insertVisualBlockNode(markdownFragmentToVisual("```" + autoLang + "\n\n```"), null, "visual-codeblock");
    }
    if (id === "mathblock") {
      return insertVisualBlockNode(createVisualBlock("math"), null, "visual-math");
    }
    if (id === "callout") {
      return insertVisualBlockNode(createVisualBlock("callout"), null, "visual-callout");
    }
    if (id === "hr") {
      return insertVisualBlockNode(createVisualBlock("hr"), null, "visual-hr");
    }
    if (id === "frontmatter" || id === "footnote" || id === "comment" || id === "task" || id === "toggleTaskStatus" || id === "headingLevelUp" || id === "headingLevelDown" || id === "insertToc" || id === "copyToc") {
      return runSourceCommandFromVisual(id, id === "footnote");
    }
    return false;
  }

  function execVisual(command, value) {
    preview.focus();
    document.execCommand(command, false, value || null);
    handleVisualInput();
    flushHistory("visual-command");
    return true;
  }

  function wrapSelection(before, after, placeholder) {
    var start = input.selectionStart;
    var end = input.selectionEnd;
    var selected = input.value.slice(start, end) || placeholder;
    setInputValue(input.value.slice(0, start) + before + selected + after + input.value.slice(end), start + before.length, start + before.length + selected.length);
  }

  function createMarkdownLink(label, url, title) {
    var text = label == null ? "link" : normalizeMarkdownInlineText(label);
    var href = normalizeMarkdownDestination(url || "");
    var cleanTitle = escapeMarkdownTitle(title || "");
    return cleanTitle
      ? "[" + text + "](" + href + " \"" + cleanTitle + "\")"
      : "[" + text + "](" + href + ")";
  }

  function createMarkdownImage(alt, url, title) {
    var text = normalizeMarkdownInlineText(alt || "image") || "image";
    var href = normalizeMarkdownDestination(url || "");
    if (!href) return "![" + text + "]()";
    var cleanTitle = escapeMarkdownTitle(title || "");
    return cleanTitle
      ? "![" + text + "](" + href + " \"" + cleanTitle + "\")"
      : "![" + text + "](" + href + ")";
  }

  function insertLink() {
    var start = input.selectionStart;
    var end = input.selectionEnd;
    var selected = normalizeMarkdownInlineText(input.value.slice(start, end) || "link") || "link";
    showPromptDialog(uiDialogText("linkPrompt"), "https://", uiDialogText("titleLink")).then(function (url) {
      if (!url) return;
      var value = createMarkdownLink(selected, url);
      setInputValue(input.value.slice(0, start) + value + input.value.slice(end), start + 1, start + 1 + selected.length);
    });
  }

  function toggleComment() {
    var value = input.value;
    var start = input.selectionStart;
    var end = input.selectionEnd;
    var range = start === end ? getSelectedLineRange() : { start: start, end: end };
    var selected = value.slice(range.start, range.end);
    var trimmed = selected.trim();
    if (/^<!--[\s\S]*-->$/.test(trimmed)) {
      var leading = selected.indexOf(trimmed);
      var trailing = selected.length - leading - trimmed.length;
      var inner = trimmed.slice(4, -3);
      if (inner.charAt(0) === " " && inner.charAt(inner.length - 1) === " ") {
        inner = inner.slice(1, -1);
      } else if (inner.charAt(0) === "\n" && inner.charAt(inner.length - 1) === "\n") {
        inner = inner.slice(1, -1);
      }
      var uncommented = selected.slice(0, leading) + inner + selected.slice(selected.length - trailing);
      setInputValue(value.slice(0, range.start) + uncommented + value.slice(range.end), range.start + leading, range.start + leading + inner.length);
      return;
    }
    var next = selected.indexOf("\n") === -1
      ? "<!-- " + (selected || "comment") + " -->"
      : "<!--\n" + selected + "\n-->";
    var selectionOffset = selected.indexOf("\n") === -1 ? 5 : 5;
    setInputValue(value.slice(0, range.start) + next + value.slice(range.end), range.start + selectionOffset, range.start + selectionOffset + (selected || "comment").length);
  }

  function insertImage() {
    flushEditorInput();
    var epoch = state.documentEpoch;
    var mode = state.mode;
    var original = input.value;
    var start = input.selectionStart;
    var end = input.selectionEnd;
    var anchor = mode === "write" ? topLevelPreviewBlock(state.visualBlock || getVisualBlockFromSelection()) : null;
    var blockIndex = anchor ? Array.prototype.indexOf.call(preview.children, anchor) : -1;
    var target = {
      isCurrent: function () {
        if (state.documentEpoch !== epoch || state.mode !== mode) return false;
        flushEditorInput();
        return input.value === original;
      },
      insert: function (markdown) {
        if (mode === "write") {
          var block = anchor && preview.contains(anchor) ? anchor : preview.children[blockIndex];
          insertVisualBlockNode(markdownFragmentToVisual(markdown), block, "visual-image");
        } else {
          input.setSelectionRange(start, end);
          insertBlock(markdown);
        }
      },
    };
    var title = uiDialogText("titleImage");
    return showDialog({
      title: title,
      message: uiDialogText("imageSourcePrompt"),
      restoreEditorFocus: false,
      buttons: [
        { label: uiDialogText("imageFileChoice"), value: "file", primary: true },
        { label: uiDialogText("imageAddressChoice"), value: "address" },
        { label: uiDialogText("cancel"), value: null }
      ],
    }).then(function (choice) {
      if (!choice || !target.isCurrent()) return;
      if (choice === "file") return pickImageFile(target);
      return showPromptDialog(uiDialogText("imageAltPrompt"), "image", title).then(function (alt) {
        if (!alt || !target.isCurrent()) return;
        return showPromptDialog(uiDialogText("imageUrlPrompt"), "https://", title).then(function (url) {
          if (url && target.isCurrent()) target.insert(createMarkdownImage(alt, url));
        });
      });
    });
  }

  function pickImageFile(target) {
    if (hasNativeBridge()) {
      return callNativeBridge("pickDocumentImage").then(function (result) {
        if (!result || result.canceled || !target.isCurrent()) return;
        return insertImageData(result.fileName, result.dataUrl, state.documentEpoch, state.nativeFileToken, target);
      }).catch(function (error) {
        if (target.isCurrent()) setSaveStatus("imageReadFailed", error.message);
      });
    }
    imageInput.value = "";
    imageInput.oncancel = function () { imageInput.onchange = null; };
    imageInput.onchange = function () {
      var file = imageInput.files[0];
      imageInput.onchange = null;
      imageInput.value = "";
      if (file && target.isCurrent()) insertImageFile(file, target);
    };
    imageInput.click();
  }

  function applyHeading(level) {
    if (state.settings && state.settings.headingStyle === "setext" && (level === 1 || level === 2)) {
      var range = getSelectedLineRange();
      var underlineChar = level === 1 ? "=" : "-";
      var bodyLines = input.value.slice(range.start, range.end).split("\n")
        .map(function (line) {
          return line.replace(/^#{1,6}[ \t]+/, "").replace(/^(?:={2,}|-{2,})[ \t]*$/, "");
        });
      while (bodyLines.length && !bodyLines[bodyLines.length - 1].trim()) bodyLines.pop();
      var next = bodyLines.map(function (line) {
        if (!line.trim()) return line;
        return line + "\n" + underlineChar.repeat(Math.max(3, line.length));
      }).join("\n");
      setInputValue(input.value.slice(0, range.start) + next + input.value.slice(range.end), range.start, range.start + next.length);
      return;
    }
    transformSelectedLines(function (line) {
      return "#".repeat(level) + " " + line.replace(/^#{1,6}\s+/, "").trim();
    });
  }

  function applyParagraph() {
    transformSelectedLines(function (line) {
      return line.replace(/^#{1,6}\s+/, "");
    });
  }

  function toggleQuote() {
    if (state.settings && state.settings.strict && blockConflictForStrict("quote")) {
      setSaveStatus("strictQuoteHint");
      return;
    }
    transformSelectedLines(function (line) {
      return /^>\s?/.test(line) ? line.replace(/^>\s?/, "") : "> " + line;
    });
  }

  function toggleLinePrefix(prefix) {
    if (state.settings && state.settings.strict && blockConflictForStrict("list")) {
      setSaveStatus("strictListHint");
      return;
    }
    transformSelectedLines(function (line) {
      var escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      var re = new RegExp("^" + escaped);
      return re.test(line) ? line.replace(re, "") : prefix + line.replace(/^\s*(?:[-+*]|\d+[.)])\s+/, "");
    });
  }

  function stripInlineMarkdownFromSelection() {
    transformSelectedLines(function (line) {
      return line
        .replace(/<u>([\s\S]*?)<\/u>/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/==([^=]+)==/g, "$1")
        .replace(/~~([^~]+)~~/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\^([^^]+)\^/g, "$1");
    });
  }

  function changeHeadingLevel(delta) {
    transformSelectedLines(function (line) {
      var match = /^( {0,3})(#{1,6})([ \t]+)(.*)$/.exec(line);
      if (!match) return line;
      var level = Math.min(6, Math.max(1, match[2].length + delta));
      return match[1] + Array(level + 1).join("#") + " " + match[4];
    });
  }

  function toggleTaskStatusInSelection() {
    transformSelectedLines(function (line) {
      var match = /^(\s*(?:[-+*]|\d+[.)])[ \t]+)\[([ xX])\]([ \t]+)(.*)$/.exec(line);
      if (!match) return line;
      var next = match[2] === " " ? "x" : " ";
      return match[1] + "[" + next + "]" + match[3] + match[4];
    });
  }

  function pasteAsPlainText() {
    var insertPlain = function (text) {
      if (!text) return;
      if (state.mode === "write") {
        document.execCommand("insertText", false, text);
        syncAndRefreshPreview();
        setSaveStatus("edited");
      } else {
        insertTextAtCursor(text);
      }
    };
    if (hasNativeBridge()) {
      callNativeBridge("getClipboardText").then(function (result) {
        if (!result || !result.ok || !result.text) return;
        insertPlain(result.text);
      }).catch(function () { /* clipboard unavailable */ });
      return;
    }
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (text) {
        insertPlain(text);
      }).catch(function () { /* clipboard unavailable */ });
    }
  }

  function refreshAllMath() {
    preview.querySelectorAll("[data-katex-src]").forEach(function (node) {
      node.removeAttribute("data-katex-src");
    });
    renderMathInPreview();
  }

  function transformSelectedLines(transform) {
    var range = getSelectedLineRange();
    var selected = input.value.slice(range.start, range.end);
    var next = selected.split("\n").map(transform).join("\n");
    setInputValue(input.value.slice(0, range.start) + next + input.value.slice(range.end), range.start, range.start + next.length);
  }

  function replaceCurrentLine(value) {
    var range = getSelectedLineRange();
    setInputValue(input.value.slice(0, range.start) + value + input.value.slice(range.end), range.start, range.start + value.length);
  }

  function insertBlock(markdown) {
    var start = input.selectionStart;
    var before = input.value.slice(0, start);
    var after = input.value.slice(input.selectionEnd);
    var needsBefore = before && !before.endsWith("\n") ? "\n" : "";
    var needsAfter = after && !after.startsWith("\n") ? "\n" : "";
    var value = needsBefore + markdown + needsAfter;
    setInputValue(before + value + after, start + needsBefore.length, start + needsBefore.length + markdown.length);
  }

  function insertTable(rows, cols) {
    var header = [];
    var divider = [];
    var body = [];
    for (var c = 1; c <= cols; c += 1) {
      header.push("Column " + c);
      divider.push("---");
    }
    for (var r = 1; r < rows; r += 1) {
      body.push("| " + header.map(function () { return " "; }).join(" | ") + " |");
    }
    insertBlock("| " + header.join(" | ") + " |\n| " + divider.join(" | ") + " |\n" + body.join("\n"));
  }

  function insertCodeBlock() {
    var settings = state.settings || {};
    var autoLang = settings.autoLangWhen !== "never" && settings.defaultCodeLang ? settings.defaultCodeLang : "text";
    insertBlock("```" + autoLang + "\n\n```");
    var pos = input.selectionStart + 3 + autoLang.length + 1;
    input.setSelectionRange(pos, pos);
  }

  function insertMathBlock() {
    insertBlock("$$\n\n$$");
    var pos = input.selectionStart + 3;
    input.setSelectionRange(pos, pos);
  }

  function insertCallout(kind) {
    insertBlock("> [!" + kind + "]\n> ");
  }

  function insertFootnote() {
    var id = "note" + (Object.keys((state.lastParse && state.lastParse.footnotes) || {}).length + 1);
    wrapSelection("", "[^" + id + "]", "text");
    input.value += "\n\n[^" + id + "]: ";
    updateAll();
    scheduleSave();
  }

  function insertFrontmatter() {
    if (/^(---|\+\+\+)/.test(input.value.trimStart())) return;
    setInputValue("---\ntitle: " + docTitle.value + "\ntags: draft\n---\n\n" + input.value, 0, 0);
  }

  function getSelectedLineRange() {
    var start = input.selectionStart;
    var end = input.selectionEnd;
    var value = input.value;
    var lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    var lineEnd = value.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = value.length;
    return { start: lineStart, end: lineEnd };
  }

  function getCurrentBlockRange() {
    var value = input.value;
    var start = input.selectionStart;
    var blockStart = value.lastIndexOf("\n\n", Math.max(0, start - 1));
    blockStart = blockStart === -1 ? 0 : blockStart + 2;
    var blockEnd = value.indexOf("\n\n", input.selectionEnd);
    blockEnd = blockEnd === -1 ? value.length : blockEnd;
    return { start: blockStart, end: blockEnd };
  }

  function moveBlock(direction) {
    var value = input.value;
    var range = getCurrentBlockRange();
    var block = value.slice(range.start, range.end);
    if (direction < 0) {
      var previousEnd = Math.max(0, range.start - 2);
      var previousStart = value.lastIndexOf("\n\n", Math.max(0, previousEnd - 1));
      previousStart = previousStart === -1 ? 0 : previousStart + 2;
      if (previousEnd <= previousStart) return;
      var previous = value.slice(previousStart, previousEnd);
      var nextValue = value.slice(0, previousStart) + block + "\n\n" + previous + value.slice(range.end);
      setInputValue(nextValue, previousStart, previousStart + block.length);
    } else {
      var nextStart = range.end + 2;
      if (nextStart >= value.length) return;
      var nextEnd = value.indexOf("\n\n", nextStart);
      nextEnd = nextEnd === -1 ? value.length : nextEnd;
      var next = value.slice(nextStart, nextEnd);
      var moved = value.slice(0, range.start) + next + "\n\n" + block + value.slice(nextEnd);
      setInputValue(moved, range.start + next.length + 2, range.start + next.length + 2 + block.length);
    }
  }

  function duplicateBlock() {
    var range = getCurrentBlockRange();
    var block = input.value.slice(range.start, range.end);
    setInputValue(input.value.slice(0, range.end) + "\n\n" + block + input.value.slice(range.end), range.end + 2, range.end + 2 + block.length);
  }

  function deleteBlock() {
    var range = getCurrentBlockRange();
    var end = range.end;
    if (input.value.slice(end, end + 2) === "\n\n") end += 2;
    setInputValue(input.value.slice(0, range.start) + input.value.slice(end), range.start, range.start);
  }

  function setInputValue(value, start, end) {
    state.referenceEdits = {};
    input.value = value;
    input.setSelectionRange(start, end == null ? start : end);
    updateAll();
    scheduleSave();
    flushHistory("source-command");
    input.focus();
  }

  function currentSourceLine() {
    var pos = input.selectionStart;
    var value = input.value;
    var lineStart = value.lastIndexOf("\n", Math.max(0, pos - 1)) + 1;
    var lineEnd = value.indexOf("\n", pos);
    if (lineEnd === -1) lineEnd = value.length;
    return value.slice(lineStart, lineEnd);
  }

  function listContinuationFor(line) {
    var text = String(line || "");
    var ordered = /^(\s*)(\d+)([.)])(\s+)(.*)$/.exec(text);
    if (ordered) {
      var body = ordered[5];
      if (!body.trim()) return "";
      return ordered[1] + (Number(ordered[2]) + 1) + ordered[3] + " ";
    }
    var bullet = /^(\s*)([-+*])(\s+)(.*)$/.exec(text);
    if (bullet) {
      if (!bullet[4].trim()) return "";
      return bullet[1] + bullet[2] + " ";
    }
    var quote = /^(\s*> ?)(.*)$/.exec(text);
    if (quote) {
      if (!quote[2].trim()) return "";
      return quote[1];
    }
    return "";
  }

  function sourceCodeRegion() {
    flushSourceRefresh();
    var value = input.value, start = input.selectionStart, end = input.selectionEnd;
    var blocks = state.lastParse && state.lastParse.blocks || [];
    for (var index = 0; index < blocks.length; index++) {
      var block = blocks[index];
      if (block.type !== "code" || start < block.sourceStart) continue;
      var headerEnd = value.indexOf("\n", block.sourceStart);
      if (headerEnd < 0) continue;
      var fence = parseMarkdownFenceStart(value.slice(block.sourceStart, headerEnd));
      if (!fence) continue;
      var contentStart = headerEnd + 1, contentEnd = value.length, lineStart = contentStart;
      while (lineStart < value.length) {
        var lineEnd = value.indexOf("\n", lineStart);
        if (lineEnd < 0) lineEnd = value.length;
        if (isMarkdownFenceClose(value.slice(lineStart, lineEnd), fence.marker)) {
          contentEnd = Math.max(contentStart, lineStart - 1); break;
        }
        lineStart = lineEnd + 1;
      }
      if (start < contentStart || end > contentEnd) continue;
      return { start: contentStart, end: contentEnd, language: getMarkdownFenceLanguage(normalizeMarkdownFenceInfo(fence.info, fence.marker)) };
    }
    return null;
  }

  function handleSourceCodeKey(event) {
    if (sourceEditorCore && sourceEditorCore.isComposing(event)) return;
    // Plain textarea insertion already has the correct text/caret semantics.
    // Only keys with a code editing policy need current parsed context.
    if (event.ctrlKey || event.altKey || event.metaKey ||
        !/^[()[\]{}"'`]$/.test(event.key) && !/^(Enter|Tab|Backspace|Delete)$/.test(event.key)) return;
    var region = sourceCodeRegion();
    if (!region) return;
    var backwards = input.selectionDirection === "backward";
    var anchor = (backwards ? input.selectionEnd : input.selectionStart) - region.start;
    var focus = (backwards ? input.selectionStart : input.selectionEnd) - region.start;
    var context = { ownerDocument: input.ownerDocument, language: region.language, text: input.value.slice(region.start, region.end), anchor: anchor, focus: focus };
    var edit = window.EditorCore.code.edit(context, event, {
      indentSize: state.settings && state.settings.codeIndent,
      autoPair: state.settings && state.settings.autoPair !== false && state.settings.autoPairBrackets !== false,
      autoIndent: state.settings && state.settings.alignIndent !== false,
      shiftIndent: state.settings && state.settings.codeShiftIndent !== false
    });
    if (!edit) return;
    event.preventDefault(); event.stopImmediatePropagation();
    sourceEditorCore.dispatch("source-code-key", function () {
      if (edit.changed) input.value = input.value.slice(0, region.start) + edit.text + input.value.slice(region.end);
      input.setSelectionRange(region.start + Math.min(edit.anchor, edit.focus), region.start + Math.max(edit.anchor, edit.focus), edit.anchor > edit.focus ? "backward" : "forward");
      if (edit.changed) { state.referenceEdits = {}; updateAll(); scheduleSave(); flushHistory("source-code-key"); }
      rememberEditorSelection();
    });
  }

  function insideFencedCode() {
    return !!sourceCodeRegion();
  }

  function indentSourceLines(outdent, unit) {
    unit = clampNumber(unit || 2, 1, 8, 2);
    var pad = "";
    for (var p = 0; p < unit; p += 1) pad += " ";
    var outdentRe = new RegExp("^ {" + unit + "}");
    var value = input.value;
    var start = input.selectionStart;
    var end = input.selectionEnd;
    var lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    var lineEnd = end;
    if (lineEnd > start && value.charAt(lineEnd - 1) === "\n") lineEnd -= 1;
    lineEnd = value.indexOf("\n", lineEnd);
    if (lineEnd === -1) lineEnd = value.length;
    var segment = value.slice(lineStart, lineEnd);
    var deltaStart = 0;
    var deltaEnd = 0;
    var lines = segment.split("\n").map(function (line, index) {
      var delta = 0;
      var next = line;
      if (outdent) {
        if (outdentRe.test(line)) {
          next = line.slice(unit);
          delta = -unit;
        } else if (/^\t/.test(line)) {
          next = line.slice(1);
          delta = -1;
        }
      } else {
        next = pad + line;
        delta = unit;
      }
      if (index === 0) deltaStart = delta;
      deltaEnd += delta;
      return next;
    });
    var nextValue = value.slice(0, lineStart) + lines.join("\n") + value.slice(lineEnd);
    var nextStart = start === end ? Math.max(lineStart, start + deltaStart) : Math.max(lineStart, start + deltaStart);
    var nextEnd = start === end ? nextStart : Math.max(nextStart, end + deltaEnd);
    setInputValue(nextValue, nextStart, nextEnd);
  }

  function focusLine(lineNumber, options) {
    var skipFocus = Boolean(options && options.skipFocus);
    var lines = input.value.split("\n");
    var pos = 0;
    for (var i = 0; i < lineNumber && i < lines.length; i += 1) pos += lines[i].length + 1;
    input.setSelectionRange(pos, pos);
    if (state.mode === "write") {
      markSourceLine(lineNumber);
      scrollPreviewToActiveBlock();
      var targetBlock = findPreviewBlockForLine(lineNumber);
      if (targetBlock && preview.contains(targetBlock)) {
        placeCaretAtTextOffset(targetBlock, 0);
        state.visualBlock = targetBlock;
      }
      if (!skipFocus) preview.focus();
    } else if (state.mode === "read") {
      markSourceLine(lineNumber);
      scrollPreviewToActiveBlock();
    } else {
      if (!skipFocus) input.focus();
      markSourceLine(lineNumber);
      scrollPreviewToActiveBlock();
    }
    updateCursor();
  }

  // Typora parity: outline/blocks jumps must scroll the rendered document,
  // not just move the hidden source caret.
  function scrollPreviewToActiveBlock() {
    if (state.mode !== "write" && state.mode !== "read") return;
    var block = preview.querySelector("[data-md-line].is-source-active");
    if (!block) return;
    var pane = preview.parentElement;
    if (!pane) return;
    var blockRect = block.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var top = blockRect.top - paneRect.top + pane.scrollTop - 24;
    if (top < 0) top = 0;
    pane.scrollTop = top;
  }

  function promptGoToLine(requestedLine) {
    if (state.mode === "write") {
      syncMarkdownFromPreview();
    }
    var before = input.value.slice(0, input.selectionStart);
    var currentLine = before.split("\n").length;
    var lineCount = Math.max(1, input.value.split("\n").length);
    var jump = function (requested) {
      if (requested == null) return false;
      var normalized = String(requested).trim();
      if (!/^\d+$/.test(normalized)) return false;
      var target = Math.min(lineCount, Math.max(1, parseInt(normalized, 10)));
      focusLine(target - 1);
      setSaveStatus("wentToLine", null, { line: target });
      return true;
    };
    if (arguments.length) return jump(requestedLine);
    if (typeof window.__MarkdownStudioGoToLinePrompt === "function") {
      return jump(window.__MarkdownStudioGoToLinePrompt(currentLine, lineCount));
    }
    var suffix = getUiLanguage() === "zh-CN" ? "\uff09" : ")";
    showPromptDialog(uiDialogText("goToLinePrompt") + lineCount + suffix, String(currentLine), uiDialogText("titleGoToLine")).then(function (value) {
      jump(value);
    });
    return true;
  }

  function markSourceLine(lineNumber) {
    var line = Number(lineNumber || 0);
    preview.querySelectorAll(".is-source-active").forEach(function (node) {
      node.classList.remove("is-source-active");
    });
    var block = findPreviewBlockForLine(line);
    if (block) block.classList.add("is-source-active");
    var activeLine = block ? Number(block.getAttribute("data-md-line")) : line;
    var changed = state.activeSourceLine !== activeLine;
    state.activeSourceLine = activeLine;
    if (nativeShell.workspaceEnabled) {
      if (changed && sidePanelVisible("outline")) scheduleNativeShellSync();
      return;
    }
    [outlinePanel, blocksPanel].forEach(function (panel) {
      var activeButton = null;
      panel.querySelectorAll("[data-line]").forEach(function (button) {
        button.classList.remove("active");
        var btnLine = Number(button.getAttribute("data-line"));
        if (isFinite(btnLine) && btnLine <= activeLine) activeButton = button;
      });
      if (activeButton) activeButton.classList.add("active");
    });
  }

  function findPreviewBlockForLine(lineNumber) {
    var line = Number(lineNumber || 0);
    var best = null;
    var bestLine = -1;
    preview.querySelectorAll("[data-md-line]").forEach(function (node) {
      var current = Number(node.getAttribute("data-md-line"));
      if (isFinite(current) && current <= line && current >= bestLine) {
        best = node;
        bestLine = current;
      }
    });
    return best || preview.querySelector("[data-md-line]");
  }

  function updateSlash() {
    var line = getCurrentLine();
    var active = /^\s*\/[A-Za-z-]*$/.test(line.text);
    if (!active) {
      slashMenu.classList.add("hidden");
      return;
    }
    var query = line.text.trim().slice(1).toLowerCase();
    renderSlashMenu(query);
    slashMenu.classList.remove("hidden");
  }

  function renderSlashMenu(query) {
    var items = getSlashItems(query);
    if (!items.length) {
      slashMenu.innerHTML = "<div class=\"muted-line\">No command</div>";
      return;
    }
    state.slashIndex = Math.min(state.slashIndex, items.length - 1);
    slashMenu.innerHTML = items.map(function (item, index) {
      return "<button class=\"slash-item" + (index === state.slashIndex ? " active" : "") + "\" data-id=\"" + item.id +
        "\"><span class=\"slash-key\">" + item.key + "</span><span>" + item.label + "</span></button>";
    }).join("");
    slashMenu.querySelectorAll("[data-id]").forEach(function (button) {
      button.addEventListener("click", function () {
        runSlashCommand(button.getAttribute("data-id"));
      });
    });
  }

  function runSlashCommand(id) {
    var command = blockCommands.find(function (item) { return item.id === id; });
    if (!command) return;
    replaceCurrentLine("");
    command.run();
    slashMenu.classList.add("hidden");
  }

  function getCurrentLine() {
    var value = input.value;
    var start = input.selectionStart;
    var lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    var lineEnd = value.indexOf("\n", start);
    if (lineEnd === -1) lineEnd = value.length;
    return { start: lineStart, end: lineEnd, text: value.slice(lineStart, lineEnd) };
  }

  function openTablePicker() {
    closeMenusExcept(tablePicker);
    tablePicker.classList.remove("hidden");
  }

  function renderTablePicker() {
    var rows = 8;
    var cols = 8;
    var cells = [];
    for (var r = 1; r <= rows; r += 1) {
      for (var c = 1; c <= cols; c += 1) {
        cells.push("<button class=\"table-cell-pick\" data-row=\"" + r + "\" data-col=\"" + c + "\" title=\"" + r + " x " + c + "\"></button>");
      }
    }
    tablePicker.innerHTML = "<div class=\"table-grid\">" + cells.join("") + "</div><div class=\"table-caption\">1 x 1</div>";
    var caption = tablePicker.querySelector(".table-caption");
    tablePicker.querySelectorAll(".table-cell-pick").forEach(function (cell) {
      cell.addEventListener("mouseenter", function () {
        var row = Number(cell.getAttribute("data-row"));
        var col = Number(cell.getAttribute("data-col"));
        caption.textContent = row + " x " + col;
        tablePicker.querySelectorAll(".table-cell-pick").forEach(function (other) {
          other.classList.toggle("active", Number(other.getAttribute("data-row")) <= row && Number(other.getAttribute("data-col")) <= col);
        });
      });
      cell.addEventListener("click", function () {
        insertTable(Number(cell.getAttribute("data-row")), Number(cell.getAttribute("data-col")));
        tablePicker.classList.add("hidden");
      });
    });
  }

  function openCommandPalette() {
    if (!nativeShell.workspaceEnabled) {
      openWebCommandPalette();
      return;
    }
    if (nativeEditorBlocked()) return;
    var focus = captureNativePanelFocus();
    nativeShell.dialogDepth += 1;
    updateModalAccessibility();
    callNativeBridge("showNativeCommandPalette", {
      title: commandPalette.getAttribute("aria-label"),
      placeholder: commandSearch.placeholder,
      empty: document.getElementById("commandEmpty").textContent,
      close: document.getElementById("commandCloseBtn").textContent,
      hint: uiDialogText("paletteHint"),
      countTemplate: uiDialogText("paletteCount"),
      matchesTemplate: uiDialogText("paletteMatches"),
      items: commands.map(function (command) {
        return {
          id: command.id,
          label: commandLabel(command),
          group: commandGroup(command),
          icon: commandGlyph(command),
          shortcut: commandShortcutText(command),
          search: commandSearchText(command)
        };
      })
    }).then(finish, function () { finish(null); });

    function finish(result) {
      nativeShell.dialogDepth -= 1;
      updateModalAccessibility();
      restoreNativePanelFocus(focus);
      if (!result || !result.shown) openWebCommandPalette();
      else if (commandById(result.command)) dispatchCommand(result.command);
    }
  }

  function commandSearchText(command) {
    var zh = COMMAND_ZH[command.id];
    return [command.id, command.label, command.group, zh && zh.label, zh && zh.group].join(" ").toLowerCase();
  }

  function openWebCommandPalette() {
    commandSearch.value = "";
    state.commandIndex = 0;
    renderCommandList();
    showManagedModal(commandPalette, commandSearch);
    window.setTimeout(function () { if (modalFrames.length && modalFrames[modalFrames.length - 1].modal === commandPalette) commandSearch.focus(); }, 0);
  }

  function closeCommandPalette() {
    hideManagedModal(commandPalette);
  }

  function renderCommandList(event) {
    if (event && event.type === "input") state.commandIndex = 0;
    var query = commandSearch.value.trim().toLowerCase();
    var items = commands.filter(function (command) {
      return !query || commandSearchText(command).indexOf(query) !== -1;
    });
    state.commandIndex = Math.max(0, Math.min(state.commandIndex, items.length - 1));
    document.getElementById("commandEmpty").classList.toggle("hidden", items.length > 0);
    commandList.innerHTML = items.map(function (command, index) {
      var key = commandShortcutText(command);
      return "<button class=\"command-item" + (index === state.commandIndex ? " active" : "") + "\" data-id=\"" + escapeAttr(command.id) +
        "\" id=\"command-option-" + escapeAttr(command.id) + "\" role=\"option\" aria-selected=\"" + (index === state.commandIndex) +
        "\"><span class=\"command-description\"><span class=\"command-label\">" + escapeHtml(commandLabel(command)) +
        "</span><span class=\"command-group\">" + escapeHtml(commandGroup(command)) + "</span></span>" +
        (key ? "<span class=\"command-key\">" + escapeHtml(key) + "</span>" : "") + "</button>";
    }).join("");
    var active = commandList.querySelector(".active");
    if (active) {
      commandSearch.setAttribute("aria-activedescendant", active.id);
      var row = active.getBoundingClientRect(), list = commandList.getBoundingClientRect();
      var scale = clampNumber(state.settings && state.settings.zoom, 50, 300, 100) / 100;
      if (row.top < list.top) commandList.scrollTop -= (list.top - row.top) / scale;
      else if (row.bottom > list.bottom) commandList.scrollTop += (row.bottom - list.bottom) / scale;
    } else commandSearch.removeAttribute("aria-activedescendant");
    commandList.querySelectorAll("[data-id]").forEach(function (button) {
      button.addEventListener("click", function () {
        closeCommandPalette();
        dispatchCommand(button.getAttribute("data-id"));
      });
    });
  }

  function handleCommandKeydown(event) {
    var count = commandList.querySelectorAll(".command-item").length;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      state.commandIndex = Math.min(count - 1, state.commandIndex + 1);
      renderCommandList();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      state.commandIndex = Math.max(0, state.commandIndex - 1);
      renderCommandList();
    } else if (event.key === "Enter") {
      event.preventDefault();
      var active = commandList.querySelectorAll(".command-item")[state.commandIndex];
      if (active) {
        closeCommandPalette();
        dispatchCommand(active.getAttribute("data-id"));
      }
    }
  }

  var AUTO_PAIR_BRACKETS = { "(": ")", "[": "]", "{": "}" };
  var AUTO_PAIR_QUOTES = { '"': '"', "'": "'" };
  var AUTO_PAIR_MARKDOWN = { "`": "`", "$": "$", "*": "*", "_": "_", "~": "~" };

  function autoPairCloserFor(opener) {
    if (Object.prototype.hasOwnProperty.call(AUTO_PAIR_BRACKETS, opener)) {
      return state.settings && state.settings.autoPairBrackets !== false ? AUTO_PAIR_BRACKETS[opener] : null;
    }
    if (Object.prototype.hasOwnProperty.call(AUTO_PAIR_QUOTES, opener)) {
      return state.settings && state.settings.autoPairBrackets !== false ? AUTO_PAIR_QUOTES[opener] : null;
    }
    if (Object.prototype.hasOwnProperty.call(AUTO_PAIR_MARKDOWN, opener)) {
      return state.settings && state.settings.autoPairMarkdown !== false ? AUTO_PAIR_MARKDOWN[opener] : null;
    }
    return null;
  }

  function handleSourceAutoPair(event) {
    if (sourceEditorCore && sourceEditorCore.isComposing(event)) return;
    if (!state.settings) return;
    var opener = event.key;
    if (!(opener.length === 1)) return;
    var closer = autoPairCloserFor(opener);
    if (!closer) return;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (sourceCodeRegion()) return;
    var start = input.selectionStart;
    var end = input.selectionEnd;
    if (end !== start) {
      event.preventDefault();
      var selected = input.value.slice(start, end);
      var wrapped = opener + selected + closer;
      input.value = input.value.slice(0, start) + wrapped + input.value.slice(end);
      input.setSelectionRange(start + 1, start + 1 + selected.length);
      updateAll();
      scheduleSave();
      return;
    }
    var nextChar = input.value.charAt(end);
    if (nextChar && !/[\s)\]}'",;]/.test(nextChar)) return;
    event.preventDefault();
    input.value = input.value.slice(0, start) + opener + closer + input.value.slice(end);
    input.setSelectionRange(start + 1, start + 1);
    updateAll();
    scheduleSave();
  }

  function handleKeydown(event) {
    if (sourceEditorCore && sourceEditorCore.isComposing(event)) return;
    var mod = event.ctrlKey || event.metaKey;
    if (!slashMenu.classList.contains("hidden")) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        var slashCount = slashMenu.querySelectorAll(".slash-item").length;
        state.slashIndex += event.key === "ArrowDown" ? 1 : -1;
        state.slashIndex = Math.max(0, Math.min(slashCount - 1, state.slashIndex));
        updateSlash();
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        var active = slashMenu.querySelectorAll(".slash-item")[state.slashIndex];
        if (active) runSlashCommand(active.getAttribute("data-id"));
        return;
      }
    }

    if (mod && !event.shiftKey && event.key.toLowerCase() === "n") {
      event.preventDefault();
      createNewDocument();
    } else if (mod && !event.shiftKey && event.key.toLowerCase() === "o") {
      event.preventDefault();
      handleImportClick();
    } else if (mod && !event.shiftKey && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undoHistory();
    } else if ((mod && event.key.toLowerCase() === "y") || (mod && event.shiftKey && event.key.toLowerCase() === "z")) {
      event.preventDefault();
      redoHistory();
    } else if (mod && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openCommandPalette();
    } else if (mod && event.key === ",") {
      event.preventDefault();
      openSettings();
    } else if (mod && event.key.toLowerCase() === "b") {
      event.preventDefault();
      dispatchCommand("bold");
    } else if (mod && event.key.toLowerCase() === "i") {
      event.preventDefault();
      dispatchCommand("italic");
    } else if (mod && event.shiftKey && event.key.toLowerCase() === "x") {
      event.preventDefault();
      dispatchCommand("strike");
    } else if (mod && event.shiftKey && event.key.toLowerCase() === "h") {
      event.preventDefault();
      dispatchCommand("mark");
    } else if (mod && event.key.toLowerCase() === "e") {
      event.preventDefault();
      dispatchCommand("code");
    } else if (mod && event.key.toLowerCase() === "l") {
      event.preventDefault();
      dispatchCommand("link");
    } else if (mod && !event.shiftKey && isShortcutKey(event, "/")) {
      event.preventDefault();
      dispatchCommand("comment");
    } else if (mod && event.key === "1") {
      event.preventDefault();
      applyHeading(1);
    } else if (mod && event.key === "2") {
      event.preventDefault();
      applyHeading(2);
    } else if (mod && event.key === "3") {
      event.preventDefault();
      applyHeading(3);
    } else if (mod && event.shiftKey && event.key.toLowerCase() === "q") {
      event.preventDefault();
      toggleQuote();
    } else if (mod && event.shiftKey && isShortcutKey(event, "7", "&")) {
      event.preventDefault();
      toggleLinePrefix("1. ");
    } else if (mod && event.shiftKey && isShortcutKey(event, "8", "*")) {
      event.preventDefault();
      toggleLinePrefix("- ");
    } else if (mod && event.shiftKey && isShortcutKey(event, "9", "(")) {
      event.preventDefault();
      toggleLinePrefix("- [ ] ");
    } else if (event.altKey && event.key === "ArrowUp") {
      event.preventDefault();
      moveBlock(-1);
    } else if (event.altKey && event.key === "ArrowDown") {
      event.preventDefault();
      moveBlock(1);
    } else if (mod && event.shiftKey && event.key.toLowerCase() === "d") {
      event.preventDefault();
      duplicateBlock();
    } else if (mod && event.shiftKey && event.key === "Backspace") {
      event.preventDefault();
      deleteBlock();
    } else if (event.key === "Enter" && !event.shiftKey && state.settings &&
        state.settings.alignIndent !== false) {
      var line = currentSourceLine();
      var cont = listContinuationFor(line);
      if (cont) {
        event.preventDefault();
        insertAtCursor("\n" + cont);
        updateAll();
        scheduleSave();
      }
    } else if (event.key === "Tab") {
      event.preventDefault();
      if (event.shiftKey && state.settings && state.settings.codeShiftIndent === false) return;
      var unit = insideFencedCode()
        ? clampNumber(state.settings && state.settings.codeIndent, 2, 8, 4)
        : clampNumber(state.settings && state.settings.indentSize, 2, 8, 2);
      indentSourceLines(event.shiftKey, unit);
    }
  }

  function isShortcutKey(event, key, shiftedKey) {
    // EdgeHTML can expose VK_OEM_2 without a usable key or code under modifier chords.
    if (key === "/" && (event.code === "Slash" ||
        (!event.code && event.key === "Unidentified" && (event.keyCode || event.which) === 191))) return true;
    return event.key === key || event.key === shiftedKey || event.code === "Digit" + key;
  }

  function handlePaste(event) {
    var clipboard = event.clipboardData;
    if (!clipboard) return;
    var text = clipboard.getData("text/plain");
    var html = clipboard.getData("text/html");
    if (applyClipboardPaste(text, html, clipboard.files || [])) {
      event.preventDefault();
    }
  }

  function applyClipboardPaste(text, html, files) {
    text = String(text || "");
    html = String(html || "");
    if (state.settings && state.settings.smartyMode === "paste" &&
      (state.settings.smartQuotes || state.settings.smartDashes) &&
      text.indexOf("`") === -1 && text.indexOf("$") === -1) {
      text = convertSmartPunct(text);
    }
    var selected = input.value.slice(input.selectionStart, input.selectionEnd);
    if (selected && /^(https?:\/\/|mailto:)\S+$/i.test(text.trim())) {
      var label = normalizeMarkdownInlineText(selected) || "link";
      var link = createMarkdownLink(label, text);
      setInputValue(input.value.slice(0, input.selectionStart) + link + input.value.slice(input.selectionEnd), input.selectionStart + 1, input.selectionStart + 1 + label.length);
      return true;
    }

    if (html) {
      var markdown = htmlToMarkdown(html);
      if (markdown.trim()) {
        insertAtCursor(markdown);
        return true;
      }
    }

    // Plain text that already carries Markdown math ($$ blocks or $...$)
    // should be kept verbatim; going through paragraph cleanup would strip
    // the LaTeX the user copied from a Markdown-aware editor.
    if (/^\s*\$\$[\s\S]+\$\$\s*$/.test(text) || /\$[^$\n]+\$/ .test(text)) {
      insertAtCursor(text);
      return true;
    }

    var insertedImage = false;
    Array.prototype.forEach.call(files || [], function (file) {
      if (/^image\//.test(file.type)) {
        insertImageFile(file);
        insertedImage = true;
      }
    });
    return insertedImage;
  }

  // ---- Typora live render: the block under the caret shows raw Markdown ----
  function caretTextOffsetIn(root) {
    var selection = window.getSelection();
    if (!selection || !selection.rangeCount) return 0;
    var range = selection.getRangeAt(0);
    if (!root.contains(range.startContainer)) return 0;
    var pre = document.createRange();
    pre.selectNodeContents(root);
    try {
      pre.setEnd(range.startContainer, range.startOffset);
    } catch (error) {
      return 0;
    }
    return pre.toString().length;
  }

  function placeCaretAtTextOffset(root, offset) {
    var selection = window.getSelection();
    if (!selection) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var node;
    var remaining = Math.max(0, offset);
    while ((node = walker.nextNode())) {
      var len = node.nodeValue.length;
      // hidden helper text (e.g. a link's invisible brackets) cannot host a
      // caret: consume its length but place at the nearest visible node
      var hiddenHost = node.parentNode && node.parentNode.classList && node.parentNode.classList.contains("md-raw-hidden");
      if (!hiddenHost && remaining <= len) {
        var range = document.createRange();
        range.setStart(node, remaining);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        return;
      }
      remaining -= len;
    }
    var endRange = document.createRange();
    endRange.selectNodeContents(root);
    endRange.collapse(false);
    selection.removeAllRanges();
    selection.addRange(endRange);
  }

  function blockLineRange(block) {
    var start = Number(block.getAttribute("data-md-line"));
    if (!isFinite(start)) return null;
    var lines = input.value.split("\n");
    var endExclusive = lines.length;
    var node = block.nextElementSibling;
    while (node) {
      var line = node.getAttribute && node.getAttribute("data-md-line");
      if (line !== null && line !== undefined && line !== "") {
        endExclusive = Number(line);
        break;
      }
      node = node.nextElementSibling;
    }
    if (!isFinite(endExclusive) || endExclusive > lines.length) endExclusive = lines.length;
    while (endExclusive > start + 1 && String(lines[endExclusive - 1] || "").trim() === "") endExclusive -= 1;
    if (start >= endExclusive) return null;
    return { start: start, end: endExclusive };
  }

  function rawifyBlock(block, caretOffset) {
    var range = blockLineRange(block);
    if (!range) return false;
    var raw = input.value.split("\n").slice(range.start, range.end).join("\n");
    state.sourceBlock = block;
    state.sourceBlockRange = range;
    withPreviewEditingSuspended(function () {
      block.innerHTML = escapeHtml(raw);
      block.classList.add("md-source-view");
    });
    placeCaretAtTextOffset(block, caretOffset || 0);
    return true;
  }

  function transitionSourceView(target) {
    if (state.sourceSwapping) return;
    state.sourceSwapping = true;
    try {
      var clickOffset = target ? caretTextOffsetIn(target) : 0;
      var block = state.sourceBlock;
      if (block && !preview.contains(block)) {
        // The preview was rebuilt (table ops, settings re-render, ...); the
        // tracked node is detached - drop it instead of splicing stale text.
        state.sourceBlock = null;
        state.sourceBlockRange = null;
        block = null;
      }
      if (block) {
        var raw = String(block.innerText || "").replace(/\n+$/, "");
        var range = state.sourceBlockRange || blockLineRange(block);
        if (range) {
          var lines = input.value.split("\n");
          var mid = raw === "" ? [""] : raw.split("\n");
          input.value = lines.slice(0, range.start).concat(mid, lines.slice(range.end)).join("\n");
        }
        block.classList.remove("md-source-view");
        state.sourceBlock = null;
        state.sourceBlockRange = null;
        updateAll();
        scheduleSave();
      }
      if (target) {
        var line = target.getAttribute("data-md-line");
        var fresh = line !== null ? preview.querySelector('[data-md-line="' + String(line).replace(/"/g, "") + '"]') : null;
        var dest = fresh || target;
        if (preview.contains(dest)) rawifyBlock(dest, clickOffset);
      }
    } finally {
      state.sourceSwapping = false;
    }
  }

  // ---- Live render v2: the INLINE element under the caret shows raw source;
  // headings and structured blocks (tables/lists/code) keep their rendered form.
  var RAW_INLINE_SELECTOR = "strong, em, del, mark, u, sup, sub, code, a, img, .wiki-link, .md-mention, [data-md-escaped-punctuation], [data-md-html-entity]";

  function inlineRawSource(el) {
    var text = el.textContent || "";
    var tag = el.tagName ? el.tagName.toLowerCase() : "";
    if (el.hasAttribute && el.hasAttribute("data-md-escaped-punctuation")) {
      return { source: "\\" + el.getAttribute("data-md-escaped-punctuation"), prefix: 0, suffix: 0 };
    }
    if (el.hasAttribute && el.hasAttribute("data-md-html-entity")) {
      return { source: "&" + el.getAttribute("data-md-html-entity") + ";", prefix: 0, suffix: 0 };
    }
    if (el.classList && el.classList.contains("inline-math")) {
      var mathBody = el.getAttribute("data-md-inline-math") || text;
      if (el.getAttribute("data-md-inline-syntax") === "paren") {
        return { source: "\\(" + mathBody + "\\)", prefix: 2, suffix: 2 };
      }
      if (el.getAttribute("data-md-inline-syntax") === "bracket") {
        return { source: "\\[" + mathBody + "\\]", prefix: 2, suffix: 2 };
      }
      return { source: "$" + mathBody + "$", prefix: 1, suffix: 1 };
    }
    if (tag === "img") {
      var src = documentImageSource(el);
      var alt = el.getAttribute("alt") || "";
      var title = el.getAttribute("title") || "";
      return { source: "![" + alt + "](" + src + (title ? " \"" + title + "\"" : "") + ")", prefix: 2, suffix: 1 };
    }
    if (el.classList && el.classList.contains("wiki-link")) {
      var target = el.getAttribute("data-md-wiki-target") || "";
      var alias = el.getAttribute("data-md-wiki-alias") || "";
      return { source: "[[" + target + (alias ? "|" + alias : "") + "]]", prefix: 2, suffix: 2 };
    }
    if (el.classList && el.classList.contains("md-mention")) {
      return { source: text, prefix: 0, suffix: 0 };
    }
    if (el.hasAttribute && el.hasAttribute("data-md-inline-footnote")) {
      return { source: "^[" + decodeDataAttr(el.getAttribute("data-md-inline-footnote")) + "]", prefix: 2, suffix: 1 };
    }
    if (el.hasAttribute && el.hasAttribute("data-md-footnote-ref")) {
      return { source: "[^" + el.getAttribute("data-md-footnote-ref") + "]", prefix: 0, suffix: 0 };
    }
    if (tag === "strong") {
      var smarker = el.getAttribute("data-md-strong-marker") || "**";
      return { source: smarker + text + smarker, prefix: smarker.length, suffix: smarker.length };
    }
    if (tag === "em") {
      var emarker = el.getAttribute("data-md-em-marker") || "*";
      return { source: emarker + text + emarker, prefix: emarker.length, suffix: emarker.length };
    }
    if (el.hasAttribute && el.hasAttribute("data-md-html-inline")) {
      var inlineHtmlTag = String(el.getAttribute("data-md-html-inline") || tag).toLowerCase();
      return { source: "<" + inlineHtmlTag + ">" + text + "</" + inlineHtmlTag + ">", prefix: inlineHtmlTag.length + 2, suffix: inlineHtmlTag.length + 3 };
    }
    if (tag === "del") return { source: "~~" + text + "~~", prefix: 2, suffix: 2 };
    if (tag === "mark") return { source: "==" + text + "==", prefix: 2, suffix: 2 };
    if (tag === "u") return { source: "<u>" + text + "</u>", prefix: 3, suffix: 4 };
    if (tag === "sup" || tag === "sub") {
      var caret = tag === "sup" ? "^" : "~";
      return { source: caret + text + caret, prefix: 1, suffix: 1 };
    }
    if (tag === "code") {
      var fenceCount = Number(el.getAttribute("data-md-code-fence")) || 1;
      var raw = el.hasAttribute("data-md-code-raw") ? decodeDataAttr(el.getAttribute("data-md-code-raw")) : text;
      var fence = "";
      for (var f = 0; f < fenceCount; f += 1) fence += "`";
      var pad = raw.charAt(0) === "`" || raw.charAt(raw.length - 1) === "`" ? " " : "";
      var open = fence + pad;
      return { source: open + raw + pad + fence, prefix: open.length, suffix: fence.length + pad.length };
    }
    if (tag === "a") {
      if (el.getAttribute("data-md-autolink") === "true") {
        return { source: text, prefix: 0, suffix: 0 };
      }
      var href = el.getAttribute("href") || "";
      var aTitle = el.getAttribute("title") || "";
      var suffix = "](" + href + (aTitle ? " \"" + aTitle + "\"" : "") + ")";
      return { source: "[" + text + suffix, prefix: 1, suffix: suffix.length };
    }
    return null;
  }

  function appendRawPart(parent, cls, text) {
    var node = document.createElement("span");
    node.className = cls;
    node.textContent = text;
    parent.appendChild(node);
    return node;
  }

  function rawifyInline(el) {
    var rawInfo = inlineRawSource(el);
    if (!rawInfo) return false;
    var raw = rawInfo.source;
    var block = el.closest ? el.closest("[data-md-line]") : null;
    if (!block || !preview.contains(block)) return false;
    var caretOffset = caretTextOffsetIn(el);
    var preRange = document.createRange();
    preRange.selectNodeContents(block);
    try {
      preRange.setEnd(el, 0);
    } catch (error) {
      return false;
    }
    var preLen = preRange.toString().length;
    state.sourceInlineMeta = {
      block: block,
      tag: el.tagName.toLowerCase(),
      preLen: preLen,
      prefixLen: rawInfo.prefix,
      suffixLen: rawInfo.suffix,
      spanLen: raw.length,
    };
    var tag = el.tagName ? el.tagName.toLowerCase() : "";
    var isMathSpan = el.classList && el.classList.contains("inline-math");
    var isLinkSpan = tag === "a" && el.getAttribute("data-md-autolink") !== "true";
    var span = document.createElement("span");
    span.className = "md-raw-inline";
    span.setAttribute("data-md-raw-inline", "true");
    if (isMathSpan) {
      // Typora raw math: gray delimiters around the TeX body, preserving the
      // author's delimiter style ($...$ or \(...\))
      var mathSyntax = el.getAttribute("data-md-inline-syntax");
      var openDelim = mathSyntax === "paren" ? "\\(" : "$";
      var closeDelim = mathSyntax === "paren" ? "\\)" : "$";
      var delimLen = openDelim.length;
      span.classList.add("md-raw-math");
      appendRawPart(span, "md-raw-delimiter", openDelim);
      span.appendChild(document.createTextNode(raw.slice(delimLen, raw.length - delimLen)));
      appendRawPart(span, "md-raw-delimiter", closeDelim);
    } else if (isLinkSpan) {
      // Typora hides a link's square brackets while active: label(href)
      span.classList.add("md-raw-link");
      var label = el.textContent || "";
      appendRawPart(span, "md-raw-hidden", "[");
      appendRawPart(span, "md-raw-link-label", label);
      appendRawPart(span, "md-raw-hidden", "]");
      appendRawPart(span, "md-raw-link-url", raw.slice(rawInfo.prefix + 1 + label.length));
    } else {
      span.textContent = raw;
    }
    // Track the raw span itself (not the detached original element): the
    // stay-in-span check compares it against element.closest(".md-raw-inline").
    state.sourceInline = span;
    withPreviewEditingSuspended(function () {
      el.parentNode.replaceChild(span, el);
    });
    // The replaceChild destroyed the caret's anchor; the browser would reset
    // the selection outside the preview and our handler would instantly
    // commit. Park the caret inside the raw span synchronously.
    placeCaretAtTextOffset(span, Math.max(0, Math.min(caretOffset + rawInfo.prefix, raw.length)));
    if (isMathSpan) {
      // Typora floats the rendered formula in a dark tooltip above the raw span
      var tooltip = document.createElement("span");
      tooltip.className = "md-math-tooltip";
      tooltip.setAttribute("data-md-tooltip", "true");
      var tooltipTex = el.getAttribute("data-md-inline-math") || raw.slice(1, raw.length - 1);
      if (katexRenderCached(tooltipTex, tooltip, false)) {
        withPreviewEditingSuspended(function () {
          span.appendChild(tooltip);
        });
      }
    }
    return true;
  }

  function caretInlineRestoreOffset() {
    var span = state.sourceInline;
    var meta = state.sourceInlineMeta;
    if (!span || !meta) return null;
    var block = meta.block;
    var caretInBlock = preview.contains(span) ? caretTextOffsetIn(block) : meta.preLen + meta.spanLen;
    var rel = caretInBlock - meta.preLen;
    var bodyLen = meta.spanLen - meta.prefixLen - meta.suffixLen;
    var mapped;
    if (rel < 0) mapped = caretInBlock;
    else if (rel <= meta.spanLen) {
      var bodyPos = rel - meta.prefixLen;
      mapped = meta.preLen + Math.min(Math.max(bodyPos, 0), bodyLen);
    } else {
      mapped = meta.preLen + bodyLen + (rel - meta.spanLen);
    }
    return { block: block, offset: mapped };
  }

  function selectionInside(node) {
    var selection = window.getSelection();
    if (!selection || !selection.rangeCount || !node) return false;
    var range = selection.getRangeAt(0);
    var container = range.startContainer;
    return node === container || (node.contains && node.contains(container.nodeType === Node.ELEMENT_NODE ? container : container.parentNode));
  }

  function commitSourceInline() {
    var span = state.sourceInline;
    if (!span) return false;
    var restore = caretInlineRestoreOffset();
    var caretStillInSpan = preview.contains(span) && selectionInside(span);
    state.sourceInline = null;
    state.sourceInlineMeta = null;
    syncAndRefreshPreview({ replacePreview: true });
    state.sourceInlineCooldown = null;
    // Only pin the caret (and arm the flip-loop cooldown) when the commit is
    // caret-preserving; when the caret already moved on, the browser's own
    // placement must stand so the new element can rawify immediately.
    if (caretStillInSpan && restore && restore.block) {
      var line = restore.block.getAttribute("data-md-line");
      var fresh = line !== null ? preview.querySelector('[data-md-line="' + String(line).replace(/"/g, "") + '"]') : null;
      var dest = fresh || restore.block;
      if (preview.contains(dest)) {
        placeCaretAtTextOffset(dest, restore.offset);
        var selAfter = window.getSelection();
        var anchorEl = null;
        if (selAfter && selAfter.rangeCount) {
          var sc = selAfter.getRangeAt(0).startContainer;
          var se = sc.nodeType === Node.ELEMENT_NODE ? sc : sc.parentElement;
          anchorEl = se && se.closest ? se.closest(RAW_INLINE_SELECTOR) : null;
          if (anchorEl && !preview.contains(anchorEl)) anchorEl = null;
        }
        if (anchorEl) {
          state.sourceInlineCooldown = { el: anchorEl, active: true };
        }
      }
    }
    return true;
  }

  function handleSelectionChange() {
    if (visualEditorCore && visualEditorCore.isComposing()) return;
    if (state.sourceSwapping || state.rendering) return;
    captureNativeShellSelection();
    if (state.mode === "write" || state.mode === "read") {
      updateCursor();
    }
    if (state.mode !== "write") return;
    if (state.sourceClickSelecting) return;
    if (state.settings && state.settings.showBlockSource === false) return;
    var selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;
    var container = selection.getRangeAt(0).startContainer;
    if (!container || !preview.contains(container)) {
      if (state.sourceInline) commitSourceInline();
      if (state.sourceBlock) transitionSourceView(null);
      return;
    }
    if (Date.now() < (state.sourceViewHoldUntil || 0)) return;
    var element = container.nodeType === Node.ELEMENT_NODE ? container : container.parentElement;
    var code = element && element.closest ? element.closest("pre") : null;
    if (code && !code.closest(".md-math, .md-diagram")) {
      if (state.sourceInline) commitSourceInline();
      if (state.sourceBlock) transitionSourceView(null);
      return;
    }
    var block = element && element.closest ? element.closest("[data-md-line]") : null;
    if (!block || !preview.contains(block)) {
      if (state.sourceInline) commitSourceInline();
      if (state.sourceBlock) transitionSourceView(null);
      return;
    }
    var blockType = block.getAttribute("data-md-block-type") || "";

    // math blocks keep the whole-block source view
    if (/^math/.test(blockType)) {
      if (state.sourceInline) commitSourceInline();
      if (block !== state.sourceBlock) transitionSourceView(block);
      return;
    }

    // headings and structured blocks stay fully rendered
    if (blockType === "heading" || !/^(paragraph|quote|list|callout)/.test(blockType)) {
      if (state.sourceInline) commitSourceInline();
      if (state.sourceBlock) transitionSourceView(null);
      return;
    }

    if (selection && !selection.isCollapsed) {
      if (state.sourceInline) commitSourceInline();
      if (state.sourceBlock && state.sourceBlock !== block) transitionSourceView(null);
      return;
    }
    if (Date.now() < (state.sourceViewHoldUntil || 0)) return;

    // staying inside the current raw inline span?
    var inRaw = element && element.closest ? element.closest(".md-raw-inline") : null;
    if (inRaw && inRaw === state.sourceInline) return;

    // a just-committed element stays quiet while the caret remains inside it;
    // leaving and re-entering re-arms the source view (Typora semantics)
    var caretEl = element && element.closest ? element.closest(RAW_INLINE_SELECTOR) : null;
    if (state.sourceInlineCooldown) {
      if (state.sourceInlineCooldown.active && caretEl === state.sourceInlineCooldown.el) {
        return;
      }
      state.sourceInlineCooldown = null;
    }

    // find the innermost rawable inline element under the caret
    var target = null;
    var walker = element;
    while (walker && walker !== block.parentElement) {
      if (walker.matches && walker.matches(RAW_INLINE_SELECTOR)) {
        if (inlineRawSource(walker) !== null) { target = walker; break; }
      }
      walker = walker.parentElement;
    }
    if (!target || preview.contains(target) === false) {
      if (state.sourceInline) commitSourceInline();
      return;
    }
    if (target === state.sourceInline) return;
    if (state.sourceInline) {
      // the commit rebuilds the preview and invalidates every node reference
      // captured above; preserve the caret target across the rebuild by
      // re-locating it in the fresh DOM (same tag, same position) and re-run
      // against the settled selection instead of rawifying a detached element
      var staleTag = target.tagName ? target.tagName.toLowerCase() : null;
      var staleIndex = -1;
      if (staleTag && block) {
        staleIndex = Array.prototype.indexOf.call(block.querySelectorAll(staleTag), target);
      }
      var lineAttr = block ? block.getAttribute("data-md-line") : null;
      commitSourceInline();
      if (lineAttr !== null && lineAttr !== undefined && staleTag && staleIndex >= 0) {
        var freshBlock = preview.querySelector('[data-md-line="' + String(lineAttr).replace(/"/g, "") + '"]');
        var freshEl = freshBlock ? freshBlock.querySelectorAll(staleTag)[staleIndex] : null;
        if (freshEl && preview.contains(freshEl)) {
          var park = document.createRange();
          park.selectNodeContents(freshEl);
          park.collapse(true);
          var parkSel = window.getSelection();
          parkSel.removeAllRanges();
          parkSel.addRange(park);
        }
      }
      handleSelectionChange();
      return;
    }
    if (state.sourceBlock) transitionSourceView(null);
    rawifyInline(target);
  }

  function spliceSourceBlockText() {
    visualInputPending = false;
    var block = state.sourceBlock;
    var range = state.sourceBlockRange;
    if (!block || !range) return false;
    if (!preview.contains(block)) {
      state.sourceBlock = null;
      state.sourceBlockRange = null;
      return false;
    }
    var raw = String(block.innerText || "").replace(/\n+$/, "");
    var lines = input.value.split("\n");
    var mid = raw === "" ? [""] : raw.split("\n");
    input.value = lines.slice(0, range.start).concat(mid, lines.slice(range.end)).join("\n");
    state.sourceBlockRange = { start: range.start, end: range.start + mid.length };
    state.lastParse = parseMarkdown(input.value);
    renderOutline(state.lastParse.outline);
    renderBlocks(state.lastParse.blocks);
    updateStats();
    scheduleSave();
    return true;
  }

  function handleVisualInput() {
    if (visualEditorCore && visualEditorCore.isComposing()) return;
    visualInputPending = true;
    if (state.rendering || state.mode !== "write") return;
    // History idle starts at input, not at the delayed DOM serialization.
    queueHistory("visual");
    var code = caretInsideVisualFence();
    if (code) code.removeAttribute("data-hl-state");
    if (state.sourceBlock) {
      window.clearTimeout(state.visualTimer);
      state.visualTimer = window.setTimeout(function () {
        if (!state.sourceBlock) return;
        if (spliceSourceBlockText()) setSaveStatus("edited");
      }, 260);
      return;
    }
    setSaveStatus("syncing");
    window.clearTimeout(state.visualTimer);
    state.visualTimer = window.setTimeout(function () {
      syncMarkdownFromPreview();
    }, 260);
  }

  function handleVisualBlur() {
    if (visualEditorCore) visualEditorCore.flush("boundary");
    if (state.mode !== "write") return;
    if (state.sourceInline) {
      commitSourceInline();
      return;
    }
    if (state.sourceBlock) {
      transitionSourceView(null);
      return;
    }
    syncMarkdownFromPreview();
  }

  function handleCalloutFoldToggle(event) {
    if (state.mode === "write") return false;
    var title = event.target && event.target.closest ? event.target.closest(".md-callout.is-foldable .callout-title") : null;
    if (!title || !preview.contains(title)) return false;
    var callout = title.closest(".md-callout");
    if (!callout) return false;
    event.preventDefault();
    event.stopPropagation();
    var collapsed = !callout.classList.contains("is-collapsed");
    callout.classList.toggle("is-collapsed", collapsed);
    callout.setAttribute("data-md-callout-fold", collapsed ? "-" : "+");
    callout.setAttribute("aria-expanded", collapsed ? "false" : "true");
    var marker = callout.querySelector(".callout-fold");
    if (marker) marker.textContent = collapsed ? "-" : "+";
    return true;
  }

  function handlePreviewSourceClick(event) {
    if (state.mode === "write") return false;
    var target = event.target;
    if (target && target.closest && target.closest("a, button, input, textarea, select, label, .task-check")) return false;
    var block = target && target.closest ? target.closest("[data-md-line]") : null;
    if (!block || !preview.contains(block)) return false;
    var line = Number(block.getAttribute("data-md-line"));
    if (!isFinite(line)) return false;
    event.preventDefault();
    event.stopPropagation();
    focusLine(line);
    return true;
  }

  function handleTaskCheckToggle(event) {
    var checkbox = event.target && event.target.closest ? event.target.closest(".task-check") : null;
    if (!checkbox || !preview.contains(checkbox)) return false;
    event.stopPropagation();
    if (state.mode !== "write") {
      event.preventDefault();
      return true;
    }
    window.setTimeout(function () {
      state.sourceViewHoldUntil = Date.now() + 450;
      syncAndRefreshPreview();
      setSaveStatus("edited");
    }, 0);
    return true;
  }


  function handleExternalLinkClick(event) {
    var link = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!link || !preview.contains(link)) return false;
    if (link.getAttribute("data-md-reference-id")) return false;
    var href = link.getAttribute("href") || "";
    if (!isExternalLink(href)) return false;
    if (state.mode === "write") return false;
    event.preventDefault();
    event.stopPropagation();
    openExternalLink(href);
    return true;
  }

  function openExternalLink(href) {
    var safe = sanitizeExternalUrl(href);
    if (!safe) {
      setSaveStatus("linkUnavailable");
      return Promise.resolve(false);
    }
    if (hasNativeBridge()) {
      return callNativeBridge("openExternalLink", { uri: safe }).then(function (result) {
        if (result && result.launched === false) {
          setSaveStatus("linkUnavailable", result.error);
          return false;
        }
        setSaveStatus("linkOpened");
        return true;
      }).catch(function (error) {
        setSaveStatus("linkUnavailable", error.message);
        return false;
      });
    }
    window.open(safe, "_blank", "noopener,noreferrer");
    setSaveStatus("linkOpened");
    return Promise.resolve(true);
  }

  function handleVisualWikiClick(event) {
    var link = event.target && event.target.closest ? event.target.closest(".wiki-link, .wiki-embed") : null;
    if (!link || !preview.contains(link)) return false;
    if (state.mode !== "write") return false;
    event.preventDefault();
    event.stopPropagation();
    showVisualWikiPopover(link);
    hideVisualInlineToolbar();
    hideVisualBlockToolbar();
    hideVisualTableToolbar();
    hideVisualReferencePopover();
    hideVisualFrontmatterPopover();
    hideVisualFootnotePopover();
    hideVisualCalloutPopover();
    hideVisualImagePopover();
    hideVisualCodeToolbar();
    hideVisualMathPopover();
    hideVisualDiagramPopover();
    closeMenusExcept();
    return true;
  }

  function showVisualWikiPopover(link) {
    state.visualWikiLink = link;
    visualWikiTarget.value = link.getAttribute("data-md-wiki-target") || link.textContent.trim();
    visualWikiAlias.value = link.getAttribute("data-md-wiki-alias") || "";
    positionVisualWikiPopover(link);
    visualWikiPopover.classList.remove("hidden");
    visualWikiTarget.focus();
    visualWikiTarget.select();
  }

  function positionVisualWikiPopover(link) {
    var pane = preview.parentElement;
    var linkRect = link.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualWikiPopover.offsetWidth || 620;
    var left = Math.max(8, Math.min(paneRect.width - width - 8, linkRect.left - paneRect.left));
    var top = linkRect.bottom - paneRect.top + pane.scrollTop + 8;
    visualWikiPopover.style.left = left + "px";
    visualWikiPopover.style.top = Math.max(8, top) + "px";
  }

  function hideVisualWikiPopover() {
    visualWikiPopover.classList.add("hidden");
    state.visualWikiLink = null;
  }

  function handleVisualWikiKeydown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      applyVisualWikiEdit();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideVisualWikiPopover();
      preview.focus();
    }
  }

  function handleVisualWikiAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-wiki-action]") : null;
    if (!button) return;
    event.preventDefault();
    var action = button.getAttribute("data-wiki-action");
    if (action === "apply") applyVisualWikiEdit();
    if (action === "unlink") unlinkVisualWiki();
  }

  function applyVisualWikiEdit() {
    var link = state.visualWikiLink;
    if (!link || !preview.contains(link)) return;
    var target = normalizeMarkdownWikiPart(visualWikiTarget.value || link.getAttribute("data-md-wiki-target") || link.textContent || "Page");
    var alias = normalizeMarkdownWikiPart(visualWikiAlias.value || "");
    if (link.classList && link.classList.contains("wiki-embed")) {
      var wrapper = document.createElement("span");
      wrapper.innerHTML = renderWikiEmbedHtml(target, alias);
      var embed = wrapper.firstElementChild;
      link.replaceWith(embed);
      state.visualWikiLink = embed;
      syncAndRefreshPreview();
      positionVisualWikiPopover(embed);
      setSaveStatus("edited");
      flushHistory("visual-wiki-embed");
      return;
    }
    link.setAttribute("data-md-wiki-target", target);
    if (alias && alias !== target) {
      link.setAttribute("data-md-wiki-alias", alias);
      link.textContent = alias;
    } else {
      link.removeAttribute("data-md-wiki-alias");
      link.textContent = target;
    }
    syncAndRefreshPreview();
    positionVisualWikiPopover(link);
    setSaveStatus("edited");
    flushHistory("visual-wiki");
  }

  function unlinkVisualWiki() {
    var link = state.visualWikiLink;
    if (!link || !preview.contains(link)) return;
    var text = document.createTextNode(link.textContent);
    link.replaceWith(text);
    hideVisualWikiPopover();
    syncAndRefreshPreview();
    setSaveStatus("edited");
    flushHistory("visual-wiki-unlink");
  }

  function handleVisualKbdClick(event) {
    var kbd = event.target && event.target.closest ? event.target.closest("kbd") : null;
    if (!kbd || !preview.contains(kbd)) return false;
    if (state.mode !== "write") return false;
    event.preventDefault();
    event.stopPropagation();
    showVisualKbdPopover(kbd);
    hideVisualInlineToolbar();
    hideVisualBlockToolbar();
    hideVisualTableToolbar();
    hideVisualReferencePopover();
    hideVisualWikiPopover();
    hideVisualFrontmatterPopover();
    hideVisualFootnotePopover();
    hideVisualCalloutPopover();
    hideVisualImagePopover();
    hideVisualCodeToolbar();
    hideVisualMathPopover();
    hideVisualDiagramPopover();
    closeMenusExcept();
    return true;
  }

  function showVisualKbdPopover(kbd) {
    state.visualKbd = kbd;
    visualKbdText.value = cleanVisualText(kbd.textContent);
    positionVisualKbdPopover(kbd);
    visualKbdPopover.classList.remove("hidden");
    visualKbdText.focus();
    visualKbdText.select();
  }

  function positionVisualKbdPopover(kbd) {
    var pane = preview.parentElement;
    var rect = kbd.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualKbdPopover.offsetWidth || 420;
    var left = Math.max(8, Math.min(paneRect.width - width - 8, rect.left - paneRect.left));
    var top = rect.bottom - paneRect.top + pane.scrollTop + 8;
    visualKbdPopover.style.left = left + "px";
    visualKbdPopover.style.top = Math.max(8, top) + "px";
  }

  function hideVisualKbdPopover() {
    visualKbdPopover.classList.add("hidden");
    state.visualKbd = null;
  }

  function handleVisualKbdKeydown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      applyVisualKbdEdit();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideVisualKbdPopover();
      preview.focus();
    }
  }

  function handleVisualKbdAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-kbd-action]") : null;
    if (!button) return;
    event.preventDefault();
    var action = button.getAttribute("data-kbd-action");
    if (action === "apply") applyVisualKbdEdit();
    if (action === "text") convertVisualKbdToText();
  }

  function applyVisualKbdEdit() {
    var kbd = state.visualKbd;
    if (!kbd || !preview.contains(kbd)) return;
    kbd.textContent = normalizeKbdText(visualKbdText.value || kbd.textContent || "Key");
    syncAndRefreshPreview();
    positionVisualKbdPopover(kbd);
    setSaveStatus("edited");
    flushHistory("visual-kbd");
  }

  function convertVisualKbdToText() {
    var kbd = state.visualKbd;
    if (!kbd || !preview.contains(kbd)) return;
    kbd.replaceWith(document.createTextNode(cleanVisualText(kbd.textContent)));
    hideVisualKbdPopover();
    syncAndRefreshPreview();
    setSaveStatus("edited");
    flushHistory("visual-kbd-text");
  }

  function handleVisualReferenceClick(event) {
    var link = event.target && event.target.closest ? event.target.closest("a[data-md-reference-id]") : null;
    if (!link || !preview.contains(link)) return false;
    if (state.mode !== "write") return false;
    event.preventDefault();
    event.stopPropagation();
    showVisualReferencePopover(link);
    hideVisualInlineToolbar();
    hideVisualBlockToolbar();
    hideVisualTableToolbar();
    hideVisualWikiPopover();
    hideVisualKbdPopover();
    hideVisualFrontmatterPopover();
    hideVisualFootnotePopover();
    hideVisualCalloutPopover();
    hideVisualImagePopover();
    hideVisualCodeToolbar();
    hideVisualMathPopover();
    hideVisualDiagramPopover();
    closeMenusExcept();
    return true;
  }

  function showVisualReferencePopover(link) {
    state.visualReferenceLink = link;
    visualReferenceText.value = link.textContent.trim();
    visualReferenceId.value = link.getAttribute("data-md-reference-id") || "";
    visualReferenceHref.value = link.getAttribute("data-md-reference-href") || link.getAttribute("href") || "";
    visualReferenceTitle.value = link.getAttribute("data-md-reference-title") || link.getAttribute("title") || "";
    positionVisualReferencePopover(link);
    visualReferencePopover.classList.remove("hidden");
    visualReferenceHref.focus();
    visualReferenceHref.select();
  }

  function positionVisualReferencePopover(link) {
    var pane = preview.parentElement;
    var linkRect = link.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualReferencePopover.offsetWidth || 760;
    var left = Math.max(8, Math.min(paneRect.width - width - 8, linkRect.left - paneRect.left));
    var top = linkRect.bottom - paneRect.top + pane.scrollTop + 8;
    visualReferencePopover.style.left = left + "px";
    visualReferencePopover.style.top = Math.max(8, top) + "px";
  }

  function hideVisualReferencePopover() {
    visualReferencePopover.classList.add("hidden");
    state.visualReferenceLink = null;
  }

  function handleVisualReferenceKeydown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      applyVisualReferenceEdit();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideVisualReferencePopover();
      preview.focus();
    }
  }

  function handleVisualReferenceAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-reference-action]") : null;
    if (!button) return;
    event.preventDefault();
    var action = button.getAttribute("data-reference-action");
    if (action === "apply") applyVisualReferenceEdit();
    if (action === "inline") convertVisualReferenceToInline();
    if (action === "unlink") unlinkVisualReference();
  }

  function applyVisualReferenceEdit() {
    var link = state.visualReferenceLink;
    if (!link || !preview.contains(link)) return;
    var oldId = link.getAttribute("data-md-reference-id") || "";
    var nextId = normalizeMarkdownLabel(visualReferenceId.value || oldId || visualReferenceText.value || "ref");
    var href = normalizeMarkdownDestination(visualReferenceHref.value || link.getAttribute("href") || "#");
    var destination = sanitizeUrl(href) ? href : "#";
    var title = normalizeMarkdownTitle(visualReferenceTitle.value || "");
    var label = normalizeMarkdownInlineText(visualReferenceText.value || link.textContent || nextId) || nextId;
    link.textContent = label;
    link.setAttribute("href", destination);
    link.setAttribute("title", title);
    link.setAttribute("data-md-reference-id", nextId);
    link.setAttribute("data-md-reference-href", destination);
    link.setAttribute("data-md-reference-title", title);
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
    rememberReferenceEdit(oldId, nextId, destination, title);
    syncAndRefreshPreview();
    state.visualReferenceLink = link;
    positionVisualReferencePopover(link);
    setSaveStatus("edited");
    flushHistory("visual-reference");
  }

  function convertVisualReferenceToInline() {
    var link = state.visualReferenceLink;
    if (!link || !preview.contains(link)) return;
    var oldId = link.getAttribute("data-md-reference-id") || "";
    link.removeAttribute("data-md-reference-id");
    link.removeAttribute("data-md-reference-href");
    link.removeAttribute("data-md-reference-title");
    var href = normalizeMarkdownDestination(visualReferenceHref.value || link.getAttribute("href") || "#");
    link.setAttribute("href", sanitizeUrl(href) ? href : "#");
    link.setAttribute("title", normalizeMarkdownTitle(visualReferenceTitle.value || ""));
    if (visualReferenceText.value.trim()) link.textContent = normalizeMarkdownInlineText(visualReferenceText.value);
    forgetReferenceDefinition(oldId);
    hideVisualReferencePopover();
    syncAndRefreshPreview();
    setSaveStatus("edited");
    flushHistory("visual-reference-inline");
  }

  function unlinkVisualReference() {
    var link = state.visualReferenceLink;
    if (!link || !preview.contains(link)) return;
    var oldId = link.getAttribute("data-md-reference-id") || "";
    link.replaceWith(document.createTextNode(link.textContent));
    forgetReferenceDefinition(oldId);
    hideVisualReferencePopover();
    syncAndRefreshPreview();
    setSaveStatus("edited");
    flushHistory("visual-reference-unlink");
  }

  function rememberReferenceEdit(oldId, nextId, href, title) {
    var oldKey = String(oldId || "").toLowerCase();
    var nextKey = String(nextId || "").toLowerCase();
    if (oldKey && oldKey !== nextKey) {
      state.referenceEdits[oldKey] = null;
    }
    state.referenceEdits[nextKey] = {
      id: nextId,
      key: nextKey,
      href: href,
      title: title || "",
      raw: formatReferenceDefinition(nextId, href, title),
    };
  }

  function forgetReferenceDefinition(id) {
    var key = String(id || "").toLowerCase();
    if (key) state.referenceEdits[key] = null;
  }

  function handleVisualFrontmatterClick(event) {
    var frontmatter = event.target && event.target.closest ? event.target.closest(".md-frontmatter") : null;
    if (!frontmatter || !preview.contains(frontmatter)) return false;
    if (state.mode !== "write") return false;
    event.preventDefault();
    event.stopPropagation();
    showVisualFrontmatterPopover(frontmatter);
    hideVisualInlineToolbar();
    hideVisualBlockToolbar();
    hideVisualTableToolbar();
    hideVisualReferencePopover();
    hideVisualWikiPopover();
    hideVisualKbdPopover();
    hideVisualFootnotePopover();
    hideVisualCalloutPopover();
    hideVisualImagePopover();
    hideVisualCodeToolbar();
    hideVisualMathPopover();
    hideVisualDiagramPopover();
    closeMenusExcept();
    return true;
  }

  function showVisualFrontmatterPopover(frontmatter) {
    state.visualFrontmatter = frontmatter;
    visualFrontmatterFence.value = normalizeFrontmatterFence(frontmatter.getAttribute("data-md-fence") || "---");
    visualFrontmatterRaw.value = decodeDataAttr(frontmatter.getAttribute("data-md-raw") || "") || getFrontmatterRawFromRows(frontmatter);
    positionVisualFrontmatterPopover(frontmatter);
    visualFrontmatterPopover.classList.remove("hidden");
    visualFrontmatterRaw.focus();
    visualFrontmatterRaw.select();
  }

  function positionVisualFrontmatterPopover(frontmatter) {
    var pane = preview.parentElement;
    var rect = frontmatter.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualFrontmatterPopover.offsetWidth || 780;
    var left = Math.max(8, Math.min(paneRect.width - width - 8, rect.left - paneRect.left));
    var top = rect.bottom - paneRect.top + pane.scrollTop + 8;
    visualFrontmatterPopover.style.left = left + "px";
    visualFrontmatterPopover.style.top = Math.max(8, top) + "px";
  }

  function hideVisualFrontmatterPopover() {
    visualFrontmatterPopover.classList.add("hidden");
    state.visualFrontmatter = null;
  }

  function handleVisualFrontmatterKeydown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      applyVisualFrontmatterEdit();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideVisualFrontmatterPopover();
      preview.focus();
    }
  }

  function handleVisualFrontmatterAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-frontmatter-action]") : null;
    if (!button) return;
    event.preventDefault();
    var action = button.getAttribute("data-frontmatter-action");
    if (action === "yaml") {
      visualFrontmatterFence.value = "---";
      applyVisualFrontmatterEdit();
    }
    if (action === "toml") {
      visualFrontmatterFence.value = "+++";
      applyVisualFrontmatterEdit();
    }
    if (action === "apply") applyVisualFrontmatterEdit();
    if (action === "remove") removeVisualFrontmatter();
  }

  function applyVisualFrontmatterEdit() {
    var frontmatter = state.visualFrontmatter;
    if (!frontmatter || !preview.contains(frontmatter)) return;
    var fence = normalizeFrontmatterFence(visualFrontmatterFence.value);
    var raw = normalizeFrontmatterRaw(visualFrontmatterRaw.value);
    frontmatter = updateVisualFrontmatter(frontmatter, fence, raw);
    syncAndRefreshPreview();
    positionVisualFrontmatterPopover(frontmatter);
    setSaveStatus("edited");
    flushHistory("visual-frontmatter");
  }

  function removeVisualFrontmatter() {
    var frontmatter = state.visualFrontmatter;
    if (!frontmatter || !preview.contains(frontmatter)) return;
    var nextFocus = frontmatter.nextElementSibling || preview.querySelector(".trailing-paragraph");
    frontmatter.remove();
    hideVisualFrontmatterPopover();
    if (nextFocus) focusVisualBlock(nextFocus);
    syncAndRefreshPreview();
    setSaveStatus("edited");
    flushHistory("visual-frontmatter-remove");
  }

  function updateVisualFrontmatter(frontmatter, fence, raw) {
    var parsed = parseFrontmatter(raw, fence === "---" ? "yaml" : "toml", fence);
    var replacement = document.createElement("div");
    replacement.innerHTML = renderFrontmatter(parsed);
    var next = replacement.firstElementChild;
    next.setAttribute("data-md-signature", encodeDataAttr(normalizeDefinitionBody(raw)));
    frontmatter.replaceWith(next);
    state.visualFrontmatter = next;
    return next;
  }

  function getFrontmatterRawFromRows(frontmatter) {
    return Array.prototype.map.call(frontmatter.querySelectorAll(".frontmatter-row"), function (row) {
      var key = row.querySelector(".frontmatter-key");
      var value = key ? key.nextElementSibling : null;
      var label = cleanVisualText(key && key.textContent);
      var text = cleanVisualText(value && value.textContent);
      return text && label ? label + ": " + text : text || label;
    }).filter(Boolean).join("\n");
  }

  function handleVisualCalloutClick(event) {
    var callout = event.target && event.target.closest ? event.target.closest(".md-callout") : null;
    if (!callout || !preview.contains(callout)) return false;
    if (state.mode !== "write") return false;
    event.preventDefault();
    event.stopPropagation();
    showVisualCalloutPopover(callout);
    hideVisualInlineToolbar();
    hideVisualBlockToolbar();
    hideVisualTableToolbar();
    hideVisualReferencePopover();
    hideVisualWikiPopover();
    hideVisualKbdPopover();
    hideVisualFrontmatterPopover();
    hideVisualFootnotePopover();
    hideVisualImagePopover();
    hideVisualCodeToolbar();
    hideVisualMathPopover();
    hideVisualDiagramPopover();
    closeMenusExcept();
    return true;
  }

  function showVisualCalloutPopover(callout) {
    state.visualCallout = callout;
    var kind = normalizeCalloutKind(callout.getAttribute("data-md-callout-kind") || "NOTE");
    visualCalloutKind.value = kind;
    visualCalloutTitle.value = normalizeCalloutTitle(callout.getAttribute("data-md-callout-title") || "", kind);
    visualCalloutFold.value = normalizeCalloutFold(callout.getAttribute("data-md-callout-fold") || "");
    visualCalloutBody.value = getVisualCalloutBody(callout);
    positionVisualCalloutPopover(callout);
    visualCalloutPopover.classList.remove("hidden");
    visualCalloutBody.focus();
    visualCalloutBody.select();
  }

  function positionVisualCalloutPopover(callout) {
    var pane = preview.parentElement;
    var rect = callout.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualCalloutPopover.offsetWidth || 840;
    var left = Math.max(8, Math.min(paneRect.width - width - 8, rect.left - paneRect.left));
    var top = rect.bottom - paneRect.top + pane.scrollTop + 8;
    visualCalloutPopover.style.left = left + "px";
    visualCalloutPopover.style.top = Math.max(8, top) + "px";
  }

  function hideVisualCalloutPopover() {
    visualCalloutPopover.classList.add("hidden");
    state.visualCallout = null;
  }

  function handleVisualCalloutKeydown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      applyVisualCalloutEdit();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideVisualCalloutPopover();
      preview.focus();
    }
  }

  function handleVisualCalloutAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-callout-action]") : null;
    if (!button) return;
    event.preventDefault();
    var action = button.getAttribute("data-callout-action");
    if (action === "apply") applyVisualCalloutEdit();
    if (action === "paragraph") convertVisualCalloutToQuote();
  }

  function applyVisualCalloutEdit() {
    var callout = state.visualCallout;
    if (!callout || !preview.contains(callout)) return;
    var kind = normalizeCalloutKind(visualCalloutKind.value);
    var title = normalizeCalloutTitle(visualCalloutTitle.value, kind);
    var fold = normalizeCalloutFold(visualCalloutFold.value);
    var body = normalizeDefinitionBody(visualCalloutBody.value || "");
    updateVisualCallout(callout, kind, title, fold, body);
    syncAndRefreshPreview();
    positionVisualCalloutPopover(callout);
    setSaveStatus("edited");
    flushHistory("visual-callout");
  }

  function convertVisualCalloutToQuote() {
    var callout = state.visualCallout;
    if (!callout || !preview.contains(callout)) return;
    var quote = document.createElement("blockquote");
    var body = getVisualCalloutBody(callout) || normalizeCalloutTitle(callout.getAttribute("data-md-callout-title"), "NOTE");
    body.split("\n").forEach(function (line) {
      var paragraph = document.createElement("p");
      paragraph.textContent = line;
      quote.appendChild(paragraph);
    });
    callout.replaceWith(quote);
    hideVisualCalloutPopover();
    focusVisualBlock(quote);
    syncAndRefreshPreview();
    setSaveStatus("edited");
    flushHistory("visual-callout-quote");
  }

  function updateVisualCallout(callout, kind, title, fold, body) {
    callout.setAttribute("data-md-callout-kind", kind);
    callout.setAttribute("data-md-callout-title", title);
    callout.classList.remove("info", "tip", "question", "warn", "danger", "example", "quote", "is-foldable", "is-collapsed");
    var tone = getCalloutTone(kind);
    if (tone) callout.classList.add(tone);
    if (fold) {
      callout.setAttribute("data-md-callout-fold", fold);
      callout.setAttribute("aria-expanded", fold === "-" ? "false" : "true");
      callout.classList.add("is-foldable");
      if (fold === "-") callout.classList.add("is-collapsed");
    } else {
      callout.removeAttribute("data-md-callout-fold");
      callout.removeAttribute("aria-expanded");
    }
    var foldHtml = fold ? "<span class=\"callout-fold\" aria-hidden=\"true\">" + escapeHtml(fold) + "</span>" : "";
    callout.innerHTML = "<div class=\"callout-title\">" + foldHtml + "<span class=\"callout-title-text\">" + escapeHtml(title) +
      "</span></div><div class=\"callout-body\">" +
      renderCalloutBody((body || "").split("\n"), (state.lastParse && state.lastParse.references) || {}, (state.lastParse && state.lastParse.footnotes) || {}) +
      "</div>";
  }

  function getVisualCalloutBody(callout) {
    return htmlToMarkdown(callout.outerHTML).split("\n").slice(1).map(function (line) {
      return line.replace(/^>\s?/, "");
    }).join("\n").replace(/\n+$/g, "");
  }

  function handleVisualFootnoteClick(event) {
    var ref = event.target && event.target.closest ? event.target.closest("[data-md-footnote-ref]") : null;
    if (!ref || !preview.contains(ref)) return false;
    if (state.mode !== "write") return false;
    event.preventDefault();
    event.stopPropagation();
    showVisualFootnotePopover(ref);
    hideVisualInlineToolbar();
    hideVisualBlockToolbar();
    hideVisualTableToolbar();
    hideVisualReferencePopover();
    hideVisualWikiPopover();
    hideVisualKbdPopover();
    hideVisualFrontmatterPopover();
    hideVisualCalloutPopover();
    hideVisualImagePopover();
    hideVisualCodeToolbar();
    hideVisualMathPopover();
    hideVisualDiagramPopover();
    closeMenusExcept();
    return true;
  }

  function showVisualFootnotePopover(ref) {
    state.visualFootnoteRef = ref;
    var id = getVisualFootnoteRefId(ref);
    var inline = ref.hasAttribute("data-md-inline-footnote");
    visualFootnoteLabel.disabled = inline;
    visualFootnoteLabel.value = inline ? ref.textContent : id;
    visualFootnoteText.value = inline ? decodeDataAttr(ref.getAttribute("data-md-inline-footnote")) : getVisualFootnoteDefinitionText(id);
    positionVisualFootnotePopover(ref);
    visualFootnotePopover.classList.remove("hidden");
    visualFootnoteText.focus();
    visualFootnoteText.select();
  }

  function positionVisualFootnotePopover(ref) {
    var pane = preview.parentElement;
    var refRect = ref.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualFootnotePopover.offsetWidth || 760;
    var left = Math.max(8, Math.min(paneRect.width - width - 8, refRect.left - paneRect.left));
    var top = refRect.bottom - paneRect.top + pane.scrollTop + 8;
    visualFootnotePopover.style.left = left + "px";
    visualFootnotePopover.style.top = Math.max(8, top) + "px";
  }

  function hideVisualFootnotePopover() {
    visualFootnotePopover.classList.add("hidden");
    state.visualFootnoteRef = null;
  }

  function handleVisualFootnoteKeydown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      applyVisualFootnoteEdit();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideVisualFootnotePopover();
      preview.focus();
    }
  }

  function handleVisualFootnoteAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-footnote-action]") : null;
    if (!button) return;
    event.preventDefault();
    var action = button.getAttribute("data-footnote-action");
    if (action === "apply") applyVisualFootnoteEdit();
    if (action === "goto") focusVisualFootnoteDefinition();
    if (action === "remove") removeVisualFootnoteReference();
  }

  function applyVisualFootnoteEdit() {
    var ref = state.visualFootnoteRef;
    if (!ref || !preview.contains(ref)) return;
    var oldId = getVisualFootnoteRefId(ref);
    var nextId = normalizeMarkdownLabel(visualFootnoteLabel.value || oldId);
    var text = normalizeDefinitionBody(visualFootnoteText.value || "");
    if (ref.hasAttribute("data-md-inline-footnote")) {
      ref.setAttribute("data-md-inline-footnote", encodeDataAttr(text));
      syncAndRefreshPreview({ replacePreview: true });
      var updatedInline = preview.querySelector('[data-md-footnote-ref="' + cssEscape(oldId) + '"]');
      if (updatedInline) showVisualFootnotePopover(updatedInline); else hideVisualFootnotePopover();
      setSaveStatus("edited");
      flushHistory("visual-footnote");
      return;
    }
    var shared = Array.prototype.some.call(preview.querySelectorAll("[data-md-footnote-ref]"), function (other) {
      return other !== ref && !other.hasAttribute("data-md-inline-footnote") && getVisualFootnoteRefId(other) === oldId;
    });
    if (nextId !== oldId) {
      ref.setAttribute("data-md-footnote-ref", nextId);
      ref.innerHTML = "<a href=\"#fn-" + escapeAttr(nextId) + "\">" + escapeHtml(nextId) + "</a>";
    }
    var referenceIndex = Array.prototype.indexOf.call(preview.querySelectorAll('[data-md-footnote-ref="' + cssEscape(nextId) + '"]'), ref);
    // Patch the reference while the generated definitions are still unchanged.
    // Their combined DOM does not own the source gaps between definitions.
    syncMarkdownFromPreview();
    var definitions = state.lastParse.footnoteDefinitions || {};
    var previous = definitions[oldId];
    var definition = definitions[nextId] || (!shared ? previous : null);
    var original = definition || previous;
    var raw = original && normalizeDefinitionBody(original.text) === text ?
      "[^" + nextId + "]" + original.raw.slice(original.raw.indexOf("]") + 1) : formatFootnoteDefinition(nextId, text);
    if (definition && (definition.id !== nextId || normalizeDefinitionBody(definition.text) !== text)) {
      replaceVisualFootnoteSource(definition, raw);
    } else if (!definition) {
      if (previous) {
        replaceVisualFootnoteSource(previous, previous.raw + "\n\n" + raw);
      } else {
        var trailing = /\n*$/.exec(input.value);
        var end = trailing.index;
        input.value = input.value.slice(0, end) + (end ? "\n\n" : "") + raw + trailing[0];
      }
    }
    updateAll();
    var updated = preview.querySelectorAll('[data-md-footnote-ref="' + cssEscape(nextId) + '"]')[referenceIndex];
    if (updated) showVisualFootnotePopover(updated);
    scheduleSave();
    setSaveStatus("edited");
    flushHistory("visual-footnote");
  }

  function replaceVisualFootnoteSource(definition, raw) {
    var preceding = input.value.split("\n").slice(0, definition.start).join("\n");
    var start = preceding.length + (definition.start ? 1 : 0);
    input.value = input.value.slice(0, start) + raw + input.value.slice(start + definition.raw.length);
  }

  function focusVisualFootnoteDefinition() {
    var ref = state.visualFootnoteRef;
    if (!ref || !preview.contains(ref)) return;
    var definition = getVisualFootnoteDefinition(getVisualFootnoteRefId(ref));
    if (!definition) {
      applyVisualFootnoteEdit();
      definition = getVisualFootnoteDefinition(getVisualFootnoteRefId(ref));
    }
    if (!definition) return;
    definition.scrollIntoView({ block: "center" });
    focusVisualBlock(definition);
  }

  function removeVisualFootnoteReference() {
    var ref = state.visualFootnoteRef;
    if (!ref || !preview.contains(ref)) return;
    var inline = ref.hasAttribute("data-md-inline-footnote");
    var text = document.createTextNode("");
    ref.replaceWith(text);
    hideVisualFootnotePopover();
    syncAndRefreshPreview({ replacePreview: inline });
    setSaveStatus("edited");
    flushHistory("visual-footnote-remove");
  }

  function getVisualFootnoteRefId(ref) {
    return normalizeMarkdownLabel(ref && ref.getAttribute("data-md-footnote-ref"));
  }

  function getVisualFootnoteDefinition(id) {
    return preview.querySelector(".md-footnotes li[data-md-footnote-id=\"" + cssEscape(id) + "\"]");
  }

  function getVisualFootnoteDefinitionText(id) {
    var definition = getVisualFootnoteDefinition(id);
    if (!definition) return "";
    var rendered = getRenderedFootnoteBodyMarkdown(definition);
    var original = decodeDataAttr(definition.getAttribute("data-md-signature"));
    var originalRendered = normalizeDefinitionBody(htmlToMarkdown(renderFootnoteBody(original,
      state.lastParse.references || {}, state.lastParse.footnotes || {})));
    return rendered === originalRendered ? original : rendered;
  }

  function handleVisualImageClick(event) {
    var image = event.target && event.target.closest ? event.target.closest("img") : null;
    if (!image || !preview.contains(image)) return false;
    if (state.mode !== "write") return false;
    event.preventDefault();
    event.stopPropagation();
    showVisualImagePopover(image);
    hideVisualInlineToolbar();
    hideVisualBlockToolbar();
    hideVisualTableToolbar();
    hideVisualReferencePopover();
    hideVisualWikiPopover();
    hideVisualKbdPopover();
    hideVisualFrontmatterPopover();
    hideVisualFootnotePopover();
    hideVisualCalloutPopover();
    hideVisualCodeToolbar();
    hideVisualMathPopover();
    hideVisualDiagramPopover();
    closeMenusExcept();
    return true;
  }

  function handleVisualMathClick(event) {
    var math = event.target && event.target.closest ? event.target.closest(".md-math, .inline-math") : null;
    if (!math || !preview.contains(math)) return false;
    if (state.mode !== "write") return false;
    if (math.classList && math.classList.contains("inline-math") && !math.classList.contains("md-math")) {
      // Typora: clicking inline math plants the caret so the inline source
      // view plus the rendered tooltip take over (no popover).
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    showVisualMathPopover(math, true);
    hideVisualInlineToolbar();
    hideVisualBlockToolbar();
    hideVisualTableToolbar();
    hideVisualReferencePopover();
    hideVisualWikiPopover();
    hideVisualKbdPopover();
    hideVisualFrontmatterPopover();
    hideVisualFootnotePopover();
    hideVisualCalloutPopover();
    hideVisualImagePopover();
    hideVisualCodeToolbar();
    closeMenusExcept();
    return true;
  }

  function showVisualMathPopover(math, focusEditor) {
    state.visualMathBlock = math && math.classList && math.classList.contains("md-math") ? math : null;
    state.visualInlineMath = math && math.classList && math.classList.contains("inline-math") ? math : null;
    visualMathSource.value = getVisualMathSource(math);
    positionVisualMathPopover(math);
    visualMathPopover.classList.remove("hidden");
    if (focusEditor) {
      visualMathSource.focus();
      visualMathSource.select();
    }
  }

  function positionVisualMathPopover(math) {
    var pane = preview.parentElement;
    var mathRect = math.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualMathPopover.offsetWidth || 620;
    var left = Math.max(8, Math.min(paneRect.width - width - 8, mathRect.left - paneRect.left));
    var top = mathRect.bottom - paneRect.top + pane.scrollTop + 8;
    visualMathPopover.style.left = left + "px";
    visualMathPopover.style.top = Math.max(8, top) + "px";
  }

  function hideVisualMathPopover() {
    visualMathPopover.classList.add("hidden");
    state.visualMathBlock = null;
    state.visualInlineMath = null;
  }

  function getVisualMathSource(math) {
    if (!math) return "";
    if (math.classList && math.classList.contains("inline-math")) {
      return cleanVisualText(math.getAttribute("data-md-inline-math") || math.textContent);
    }
    var code = math.querySelector("pre");
    return code ? cleanVisualText(code.textContent) : "";
  }

  function handleVisualMathKeydown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      applyVisualMathEdit();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideVisualMathPopover();
      preview.focus();
    }
  }

  function handleVisualMathAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-math-action]") : null;
    if (!button) return;
    event.preventDefault();
    var action = button.getAttribute("data-math-action");
    if (action === "apply") applyVisualMathEdit();
    if (action === "paragraph") convertVisualMathToParagraph();
  }

  function applyVisualMathEdit() {
    var math = state.visualMathBlock || state.visualInlineMath;
    if (!math || !preview.contains(math)) return;
    var formula = visualMathSource.value.trim() || "E = mc^2";
    if (math.classList && math.classList.contains("inline-math")) {
      math.textContent = formula;
      math.setAttribute("data-md-inline-math", formula);
      syncAndRefreshPreview();
      positionVisualMathPopover(math);
      setSaveStatus("edited");
      flushHistory("visual-inline-math");
      return;
    }
    math.innerHTML = "<div class=\"math-title\">Math</div><pre><code>" + escapeHtml(formula) + "</code></pre>";
    syncAndRefreshPreview();
    positionVisualMathPopover(math);
    setSaveStatus("edited");
    flushHistory("visual-math");
  }

  function convertVisualMathToParagraph() {
    var math = state.visualMathBlock || state.visualInlineMath;
    if (!math || !preview.contains(math)) return;
    if (math.classList && math.classList.contains("inline-math")) {
      var text = document.createTextNode(getVisualMathSource(math));
      math.replaceWith(text);
      hideVisualMathPopover();
      syncAndRefreshPreview();
      setSaveStatus("edited");
      flushHistory("visual-inline-math-text");
      return;
    }
    var paragraph = document.createElement("p");
    paragraph.textContent = getVisualMathSource(math).split("\n").join(" ");
    math.replaceWith(paragraph);
    hideVisualMathPopover();
    focusVisualBlock(paragraph);
    syncAndRefreshPreview();
    setSaveStatus("edited");
    flushHistory("visual-math-paragraph");
  }

  function handleVisualDiagramClick(event) {
    var diagram = event.target && event.target.closest ? event.target.closest(".md-diagram") : null;
    if (!diagram || !preview.contains(diagram)) return false;
    if (state.mode !== "write") return false;
    event.preventDefault();
    event.stopPropagation();
    showVisualDiagramPopover(diagram, true);
    hideVisualInlineToolbar();
    hideVisualBlockToolbar();
    hideVisualTableToolbar();
    hideVisualReferencePopover();
    hideVisualWikiPopover();
    hideVisualKbdPopover();
    hideVisualFrontmatterPopover();
    hideVisualFootnotePopover();
    hideVisualCalloutPopover();
    hideVisualImagePopover();
    hideVisualCodeToolbar();
    hideVisualMathPopover();
    closeMenusExcept();
    return true;
  }

  function showVisualDiagramPopover(diagram, focusEditor) {
    state.visualDiagram = diagram;
    visualDiagramLang.value = getVisualDiagramLang(diagram);
    visualDiagramSource.value = getVisualDiagramSource(diagram);
    positionVisualDiagramPopover(diagram);
    visualDiagramPopover.classList.remove("hidden");
    if (focusEditor) {
      visualDiagramSource.focus();
      visualDiagramSource.select();
    }
  }

  function positionVisualDiagramPopover(diagram) {
    var pane = preview.parentElement;
    var diagramRect = diagram.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualDiagramPopover.offsetWidth || 760;
    var left = Math.max(8, Math.min(paneRect.width - width - 8, diagramRect.left - paneRect.left));
    var top = diagramRect.bottom - paneRect.top + pane.scrollTop + 8;
    visualDiagramPopover.style.left = left + "px";
    visualDiagramPopover.style.top = Math.max(8, top) + "px";
  }

  function hideVisualDiagramPopover() {
    visualDiagramPopover.classList.add("hidden");
    state.visualDiagram = null;
  }

  function getVisualDiagramLang(diagram) {
    var title = diagram && diagram.querySelector(".diagram-title");
    return cleanVisualText(title && title.textContent) || "mermaid";
  }

  function getVisualDiagramSource(diagram) {
    var code = diagram && diagram.querySelector("pre");
    return code ? cleanVisualText(code.textContent) : "";
  }

  function handleVisualDiagramKeydown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      applyVisualDiagramEdit();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideVisualDiagramPopover();
      preview.focus();
    }
  }

  function handleVisualDiagramAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-diagram-action]") : null;
    if (!button) return;
    event.preventDefault();
    var action = button.getAttribute("data-diagram-action");
    if (action === "apply") applyVisualDiagramEdit();
    if (action === "code") convertVisualDiagramToCode();
  }

  function applyVisualDiagramEdit() {
    var diagram = state.visualDiagram;
    if (!diagram || !preview.contains(diagram)) return;
    var lang = normalizeCodeLanguage(visualDiagramLang.value || "mermaid");
    var source = cleanVisualText(visualDiagramSource.value) || "graph TD\n  A[Start] --> B[End]";
    diagram.setAttribute("data-md-diagram-info", encodeDataAttr(lang));
    diagram.setAttribute("data-md-diagram-info-source", encodeDataAttr(lang));
    diagram.innerHTML = "<div class=\"diagram-title\">" + escapeHtml(lang) + "</div><pre><code>" + escapeHtml(source) + "</code></pre>";
    syncAndRefreshPreview();
    positionVisualDiagramPopover(diagram);
    setSaveStatus("edited");
    flushHistory("visual-diagram");
  }

  function convertVisualDiagramToCode() {
    var diagram = state.visualDiagram;
    if (!diagram || !preview.contains(diagram)) return;
    var pre = document.createElement("pre");
    var lang = getVisualDiagramLang(diagram);
    pre.setAttribute("data-lang", lang);
    var diagramFence = diagram.getAttribute("data-md-diagram-fence") || "";
    if (diagramFence) pre.setAttribute("data-md-code-fence", diagramFence);
    pre.setAttribute("data-md-code-info-source", encodeDataAttr(lang));
    var code = document.createElement("code");
    getVisualDiagramSource(diagram).split("\n").forEach(function (line, index) {
      var row = document.createElement("span");
      row.className = "code-row";
      var no = document.createElement("span");
      no.className = "code-line-no";
      no.textContent = String(index + 1);
      var value = document.createElement("span");
      value.className = "code-line";
      value.textContent = line || " ";
      row.appendChild(no);
      row.appendChild(value);
      code.appendChild(row);
    });
    pre.appendChild(code);
    diagram.replaceWith(pre);
    hideVisualDiagramPopover();
    focusVisualBlock(pre);
    syncAndRefreshPreview();
    setSaveStatus("edited");
    flushHistory("visual-diagram-code");
  }

  function showVisualImagePopover(image) {
    state.visualImage = image;
    visualImageAlt.value = image.getAttribute("alt") || "";
    visualImageSrc.value = documentImageSource(image);
    visualImageTitle.value = image.getAttribute("title") || "";
    positionVisualImagePopover(image);
    visualImagePopover.classList.remove("hidden");
    visualImageSrc.focus();
    visualImageSrc.select();
  }

  function positionVisualImagePopover(image) {
    var pane = preview.parentElement;
    var imageRect = image.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualImagePopover.offsetWidth || 680;
    var left = Math.max(8, Math.min(paneRect.width - width - 8, imageRect.left - paneRect.left));
    var top = imageRect.bottom - paneRect.top + pane.scrollTop + 8;
    visualImagePopover.style.left = left + "px";
    visualImagePopover.style.top = Math.max(8, top) + "px";
  }

  function hideVisualImagePopover() {
    visualImagePopover.classList.add("hidden");
    state.visualImage = null;
  }

  function handleVisualImageKeydown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      applyVisualImageEdit();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideVisualImagePopover();
      preview.focus();
    }
  }

  function handleVisualImageAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-image-action]") : null;
    if (!button) return;
    event.preventDefault();
    var action = button.getAttribute("data-image-action");
    if (action === "apply") applyVisualImageEdit();
    if (action === "remove") removeVisualImage();
  }

  function applyVisualImageEdit() {
    var image = state.visualImage;
    if (!image || !preview.contains(image)) return;
    var src = visualImageSrc.value.trim();
    if (!src) return;
    image.setAttribute("src", src);
    image.removeAttribute("data-md-image-source");
    image.setAttribute("alt", visualImageAlt.value.trim() || "image");
    var title = visualImageTitle.value.trim();
    if (title) {
      image.setAttribute("title", title);
    } else {
      image.removeAttribute("title");
    }
    syncAndRefreshPreview();
    positionVisualImagePopover(image);
    setSaveStatus("edited");
    flushHistory("visual-image");
  }

  function removeVisualImage() {
    var image = state.visualImage;
    if (!image || !preview.contains(image)) return;
    var parent = image.parentElement;
    image.remove();
    if (parent && parent !== preview && !parent.textContent.trim() && !parent.querySelector("img")) {
      parent.remove();
    }
    hideVisualImagePopover();
    syncAndRefreshPreview();
    setSaveStatus("edited");
    flushHistory("visual-image-remove");
  }


  function getVisualTopBlock(target) {
    var node = target && target.nodeType === Node.TEXT_NODE ? target.parentElement : target;
    while (node && node !== preview) {
      if (node.parentElement === preview && isVisualBlockElement(node)) return node;
      node = node.parentElement;
    }
    return null;
  }

  function isVisualBlockElement(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
    return /^(P|H[1-6]|UL|OL|BLOCKQUOTE|PRE|TABLE|HR|SECTION|DIV)$/i.test(node.nodeName);
  }

  function positionVisualBlockToolbar(block) {
    var pane = preview.parentElement;
    var blockRect = block.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualBlockToolbar.offsetWidth || 226;
    var left = blockRect.left - paneRect.left - width - 10;
    if (left < 8) left = Math.min(Math.max(8, blockRect.left - paneRect.left), paneRect.width - width - 8);
    var top = blockRect.top - paneRect.top + pane.scrollTop;
    visualBlockToolbar.style.left = Math.max(8, left) + "px";
    visualBlockToolbar.style.top = Math.max(8, top) + "px";
  }

  function hideVisualBlockToolbar() {
    visualBlockToolbar.classList.add("hidden");
    state.visualBlock = null;
  }




  function updateVisualCodeToolbar(event) {
    if (nativeShell.enabled) {
      hideVisualCodeToolbar();
      return;
    }
    if (state.mode !== "write" || !event || !event.target || visualCodeToolbar.contains(event.target)) return;
    var pre = event.target.closest ? event.target.closest("pre") : null;
    if (!pre || !preview.contains(pre) || pre.closest(".md-math, .md-diagram") || pre.classList.contains("inline-math")) {
      hideVisualCodeToolbar();
      return;
    }
    state.visualCodeBlock = pre;
    state.visualCodeSelection = window.EditorCore.selection.capture(preview);
    visualCodeLang.value = pre.getAttribute("data-lang") || "text";
    hideVisualTableToolbar();
    hideVisualReferencePopover();
    hideVisualWikiPopover();
    hideVisualKbdPopover();
    hideVisualFrontmatterPopover();
    hideVisualFootnotePopover();
    hideVisualCalloutPopover();
    hideVisualImagePopover();
    hideVisualMathPopover();
    hideVisualDiagramPopover();
    positionVisualCodeToolbar(pre);
    visualCodeToolbar.classList.remove("hidden");
  }

  function positionVisualCodeToolbar(pre) {
    var pane = preview.parentElement;
    var preRect = pre.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualCodeToolbar.offsetWidth || 420;
    var left = Math.max(8, Math.min(paneRect.width - width - 8, preRect.left - paneRect.left));
    var top = preRect.top - paneRect.top + pane.scrollTop - 44;
    if (top < pane.scrollTop + 8) top = preRect.top - paneRect.top + pane.scrollTop + 8;
    visualCodeToolbar.style.left = left + "px";
    visualCodeToolbar.style.top = Math.max(8, top) + "px";
  }

  function hideVisualCodeToolbar() {
    visualCodeToolbar.classList.add("hidden");
    state.visualCodeBlock = null;
    state.visualCodeSelection = null;
  }

  function handleVisualCodeKeydown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      applyVisualCodeLanguage();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideVisualCodeToolbar();
      preview.focus();
    }
  }

  function handleVisualCodeAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-code-action]") : null;
    if (!button) return;
    event.preventDefault();
    var action = button.getAttribute("data-code-action");
    if (action === "apply") applyVisualCodeLanguage();
    if (action === "copy") copyVisualCodeBlock();
    if (action === "paragraph") convertVisualCodeToParagraph();
  }

  function applyVisualCodeLanguage() {
    var pre = state.visualCodeBlock;
    if (!pre || !preview.contains(pre)) return;
    var lang = normalizeCodeLanguage(visualCodeLang.value), bookmark = state.visualCodeSelection;
    if (bookmark) window.EditorCore.selection.restore(preview, bookmark);
    else window.EditorCore.selection.place(preview, pre, 0);
    visualEditorCore.dispatch("code-language", function () {
      var info = decodeDataAttr(pre.getAttribute("data-md-code-info-source") || pre.getAttribute("data-md-code-info") || "");
      info = /^[A-Za-z0-9_+#-]+/.test(info) ? info.replace(/^[A-Za-z0-9_+#-]+/, lang) : lang + (info ? " " + info : "");
      pre.setAttribute("data-lang", lang);
      pre.removeAttribute("data-md-code-style"); pre.removeAttribute("data-hl-state");
      if (!pre.hasAttribute("data-md-code-fence")) pre.setAttribute("data-md-code-fence", encodeDataAttr("```"));
      pre.setAttribute("data-md-code-info", encodeDataAttr(info));
      pre.setAttribute("data-md-code-info-source", encodeDataAttr(info));
      applyVisualStructureResult({ changed: true, bookmark: window.EditorCore.selection.capture(preview) }, "visual-code-language");
      positionVisualCodeToolbar(pre);
      state.visualCodeSelection = window.EditorCore.selection.capture(preview);
      return true;
    });
  }

  function copyVisualCodeBlock() {
    var pre = state.visualCodeBlock;
    if (!pre || !preview.contains(pre)) return Promise.resolve(false);
    rememberEditorSelection();
    return copyTextToClipboard(collectVisualCode(pre), "copied");
  }

  function convertVisualCodeToParagraph() {
    var pre = state.visualCodeBlock;
    if (!pre || !preview.contains(pre)) return;
    if (state.visualCodeSelection) window.EditorCore.selection.restore(preview, state.visualCodeSelection);
    var context = window.EditorCore.code.context(preview), offset = context ? Math.min(context.anchor, context.focus) : 0;
    visualEditorCore.dispatch("code-paragraph", function () {
      var paragraph = document.createElement("p");
      collectVisualCode(pre).split("\n").forEach(function (line, index) {
        if (index) paragraph.appendChild(document.createElement("br"));
        paragraph.appendChild(document.createTextNode(line));
      });
      pre.parentNode.replaceChild(paragraph, pre);
      hideVisualCodeToolbar();
      return applyVisualStructureResult({ changed: true, target: paragraph, offset: offset }, "visual-code-paragraph");
    });
  }

  function collectVisualCode(pre) {
    return window.EditorCore.code.text(pre);
  }

  function cleanVisualText(value) {
    return String(value || "").replace(/\u00a0/g, " ").replace(/\r\n?/g, "\n").trim();
  }


  function normalizeCodeLanguage(value) {
    return String(value || "text").trim().replace(/[`\s]+/g, "-") || "text";
  }

  function normalizeListMarker(value) {
    var marker = String(value || "").trim();
    return /^(?:[-+*]|\d+[.)])$/.test(marker) ? marker : "";
  }


  function positionVisualTableToolbar(cell, table) {
    if (!cell || !table) {
      hideVisualTableToolbar();
      return;
    }
    var pane = preview.parentElement;
    var cellRect = cell.getBoundingClientRect();
    var tableRect = table.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var width = visualTableToolbar.offsetWidth || 360;
    var left = Math.max(8, Math.min(paneRect.width - width - 8, cellRect.left - paneRect.left));
    var top = tableRect.top - paneRect.top + pane.scrollTop - 42;
    if (top < pane.scrollTop + 8) top = cellRect.bottom - paneRect.top + pane.scrollTop + 8;
    visualTableToolbar.style.left = left + "px";
    visualTableToolbar.style.top = Math.max(8, top) + "px";
  }

  function hideVisualTableToolbar() {
    visualTableToolbar.classList.add("hidden");
    state.visualTable = null;
    state.visualTableCell = null;
  }

  function handleVisualTableAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-table-action]") : null;
    if (!button) return;
    event.preventDefault();
    var cell = state.visualTableCell;
    var table = (cell && cell.closest ? cell.closest("table") : null) || state.visualTable;
    if (!table || !cell || !preview.contains(table) || !table.contains(cell)) return;
    runVisualTableAction(button.getAttribute("data-table-action"), table, cell);
  }

  function runVisualTableAction(action, table, cell) {
    var position = getTableCellPosition(table, cell);
    if (position.row < 0 || position.col < 0) return;
    if (action === "row-above") {
      insertVisualTableRow(table, position.row, position.col);
    } else if (action === "row-below") {
      insertVisualTableRow(table, position.row + 1, position.col);
    } else if (action === "col-left") {
      insertVisualTableColumn(table, position.col, position.row);
    } else if (action === "col-right") {
      insertVisualTableColumn(table, position.col + 1, position.row);
    } else if (action === "align-left") {
      setVisualTableColumnAlign(table, position.col, "left", cell);
    } else if (action === "align-center") {
      setVisualTableColumnAlign(table, position.col, "center", cell);
    } else if (action === "align-right") {
      setVisualTableColumnAlign(table, position.col, "right", cell);
    } else if (action === "delete-row") {
      deleteVisualTableRow(table, position.row);
    } else if (action === "delete-col") {
      deleteVisualTableColumn(table, position.col);
    }
    syncAndRefreshPreview();
    flushHistory("visual-table");
  }

  function getTableCellPosition(table, cell) {
    var rows = getVisualTableRows(table);
    for (var rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      var cells = Array.prototype.slice.call(rows[rowIndex].children);
      var colIndex = cells.indexOf(cell);
      if (colIndex !== -1) return { row: rowIndex, col: colIndex };
    }
    return { row: -1, col: -1 };
  }

  function getVisualTableRows(table) {
    return Array.prototype.slice.call(table.querySelectorAll("tr"));
  }

  function getVisualTableColumnCount(table) {
    return getVisualTableRows(table).reduce(function (max, row) {
      return Math.max(max, row.children.length);
    }, 1);
  }

  function insertVisualTableRow(table, rowIndex, focusCol) {
    var rows = getVisualTableRows(table);
    var reference = rows[Math.min(rowIndex, rows.length - 1)];
    var parent = reference && reference.parentElement || table.tBodies[0] || table;
    if (reference && reference.parentElement.tagName.toLowerCase() === "thead") parent = table.tBodies[0] || table.createTBody();
    var row = document.createElement("tr");
    var cols = getVisualTableColumnCount(table);
    var aligns = getVisualTableColumnAligns(table);
    for (var index = 0; index < cols; index += 1) {
      var cell = document.createElement("td");
      applyTableCellAlign(cell, aligns[index] || "left");
      cell.appendChild(document.createElement("br"));
      row.appendChild(cell);
    }
    if (rowIndex >= rows.length || (reference && reference.parentElement.tagName.toLowerCase() === "thead")) {
      parent.appendChild(row);
    } else {
      parent.insertBefore(row, reference);
    }
    focusVisualTableCell(row.children[Math.min(focusCol, row.children.length - 1)], table);
  }

  function insertVisualTableColumn(table, colIndex, focusRow) {
    var rows = getVisualTableRows(table);
    var aligns = getVisualTableColumnAligns(table);
    var inheritedAlign = aligns[Math.max(0, Math.min(colIndex - 1, aligns.length - 1))] || "left";
    rows.forEach(function (row) {
      var isHead = row.parentElement && row.parentElement.tagName.toLowerCase() === "thead";
      var cell = document.createElement(isHead ? "th" : "td");
      applyTableCellAlign(cell, inheritedAlign);
      cell.appendChild(document.createElement("br"));
      if (colIndex >= row.children.length) {
        row.appendChild(cell);
      } else {
        row.insertBefore(cell, row.children[colIndex]);
      }
    });
    var targetRow = rows[Math.min(focusRow, rows.length - 1)];
    focusVisualTableCell(targetRow && targetRow.children[Math.min(colIndex, targetRow.children.length - 1)], table);
  }

  function deleteVisualTableRow(table, rowIndex) {
    var rows = getVisualTableRows(table);
    if (rows.length <= 2) return;
    var row = rows[rowIndex];
    if (!row || (row.parentElement && row.parentElement.tagName.toLowerCase() === "thead")) return;
    var focusRow = rows[rowIndex + 1] || rows[rowIndex - 1];
    row.remove();
    focusVisualTableCell(focusRow && focusRow.children[0], table);
  }

  function deleteVisualTableColumn(table, colIndex) {
    var cols = getVisualTableColumnCount(table);
    if (cols <= 1) return;
    var rows = getVisualTableRows(table);
    rows.forEach(function (row) {
      var cell = row.children[colIndex];
      if (cell) cell.remove();
    });
    var targetRow = rows[0];
    focusVisualTableCell(targetRow && targetRow.children[Math.min(colIndex, cols - 2)], table);
  }

  function focusVisualTableCell(cell, table) {
    if (!cell) return;
    state.visualTable = table || cell.closest("table");
    state.visualTableCell = cell;
    focusVisualBlock(cell);
    positionVisualTableToolbar(cell, state.visualTable);
  }

  function getVisualTableColumnAligns(table) {
    var rows = getVisualTableRows(table);
    var cols = getVisualTableColumnCount(table);
    var aligns = [];
    for (var colIndex = 0; colIndex < cols; colIndex += 1) {
      var align = "";
      for (var rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
        if (rows[rowIndex].children[colIndex]) {
          align = getTableCellAlign(rows[rowIndex].children[colIndex]);
          break;
        }
      }
      aligns[colIndex] = normalizeTableAlign(align);
    }
    return aligns;
  }

  function applyTableCellAlign(cell, align) {
    if (!cell) return;
    align = normalizeTableAlign(align);
    cell.setAttribute("data-md-align", align);
    cell.style.textAlign = align;
  }

  function setVisualTableColumnAlign(table, colIndex, align, focusCell) {
    getVisualTableRows(table).forEach(function (row) {
      applyTableCellAlign(row.children[colIndex], align);
    });
    var targetRow = getVisualTableRows(table)[0];
    focusVisualTableCell(focusCell && table.contains(focusCell) ? focusCell : targetRow && targetRow.children[colIndex], table);
  }

  function handleVisualBlockAction(event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-block-action], [data-block-transform]") : null;
    if (!button) return;
    event.preventDefault();
    var block = state.visualBlock;
    if (!block || !preview.contains(block)) return;
    var transform = button.getAttribute("data-block-transform");
    if (transform) {
      runVisualBlockTransform(transform, block);
    } else {
      runVisualBlockAction(button.getAttribute("data-block-action"), block);
    }
  }

  function runVisualBlockAction(action, block) {
    if (action === "insert") {
      var paragraph = document.createElement("p");
      paragraph.appendChild(document.createElement("br"));
      block.after(paragraph);
      focusVisualBlock(paragraph);
      state.visualBlock = paragraph;
      positionVisualBlockToolbar(paragraph);
    } else if (action === "up") {
      var previous = previousVisualBlock(block);
      if (!previous) return;
      preview.insertBefore(block, previous);
      focusVisualBlock(block);
      positionVisualBlockToolbar(block);
    } else if (action === "down") {
      var next = nextVisualBlock(block);
      if (!next) return;
      preview.insertBefore(next, block);
      focusVisualBlock(block);
      positionVisualBlockToolbar(block);
    } else if (action === "duplicate") {
      var copy = block.cloneNode(true);
      block.after(copy);
      focusVisualBlock(copy);
      state.visualBlock = copy;
      positionVisualBlockToolbar(copy);
    } else if (action === "delete") {
      var fallback = nextVisualBlock(block) || previousVisualBlock(block);
      block.remove();
      if (!preview.children.length) {
        fallback = document.createElement("p");
        fallback.appendChild(document.createElement("br"));
        preview.appendChild(fallback);
      }
      if (fallback) {
        state.visualBlock = fallback;
        focusVisualBlock(fallback);
        positionVisualBlockToolbar(fallback);
      } else {
        hideVisualBlockToolbar();
      }
    }
    syncAndRefreshPreview();
  }

  function runVisualBlockTransform(type, block) {
    var next = transformVisualBlock(block, type);
    if (!next) return;
    block.replaceWith(next);
    state.visualBlock = next;
    focusVisualBlock(next);
    positionVisualBlockToolbar(next);
    syncAndRefreshPreview();
    setSaveStatus("edited");
    flushHistory("visual-block-transform");
  }

  function transformVisualBlock(block, type) {
    if (!canTransformVisualBlock(block)) return null;
    var text = getVisualBlockPlainText(block);
    if (type === "paragraph") return makeVisualElement("p", text || "");
    if (/^h[1-6]$/.test(type)) return makeVisualElement(type, text || "Heading");
    if (type === "quote") {
      var quote = document.createElement("blockquote");
      quote.appendChild(makeVisualElement("p", text || ""));
      return quote;
    }
    if (type === "bullet" || type === "ordered") {
      return makeVisualListBlock(type, text);
    }
    if (type === "codeblock") {
      var pre = document.createElement("pre");
      pre.setAttribute("data-lang", "text");
      var code = document.createElement("code");
      (text || "").split("\n").forEach(function (line, index) {
        var row = document.createElement("span");
        row.className = "code-row";
        var no = document.createElement("span");
        no.className = "code-line-no";
        no.textContent = String(index + 1);
        var value = document.createElement("span");
        value.className = "code-line";
        value.textContent = line || " ";
        row.appendChild(no);
        row.appendChild(value);
        code.appendChild(row);
      });
      pre.appendChild(code);
      return pre;
    }
    if (type === "callout") {
      var callout = document.createElement("section");
      callout.className = "md-callout";
      callout.setAttribute("data-md-callout-kind", "NOTE");
      callout.setAttribute("data-md-callout-title", "NOTE");
      var title = document.createElement("div");
      title.className = "callout-title";
      title.textContent = "NOTE";
      callout.appendChild(title);
      var body = document.createElement("div");
      body.className = "callout-body";
      body.appendChild(makeVisualElement("p", text || ""));
      callout.appendChild(body);
      return callout;
    }
    return null;
  }

  function canTransformVisualBlock(block) {
    if (!block || block.closest(".md-frontmatter, .md-footnotes, .md-table-scroll, table")) return false;
    return /^(P|H[1-6]|BLOCKQUOTE|UL|OL|PRE|SECTION|DIV)$/i.test(block.nodeName);
  }

  function getVisualBlockPlainText(block) {
    if (!block) return "";
    if (block.nodeName === "PRE") return collectVisualCode(block).trim();
    if (block.classList && block.classList.contains("md-callout")) {
      return getVisualCalloutBody(block).trim();
    }
    var clone = block.cloneNode(true);
    Array.prototype.forEach.call(clone.querySelectorAll(".callout-title, input, button, .code-line-no"), function (node) {
      node.remove();
    });
    return cleanVisualText(clone.textContent).split(/\n+/).map(function (line) {
      return line.trim();
    }).filter(Boolean).join("\n");
  }

  function makeVisualListBlock(type, text) {
    var list = document.createElement(type === "ordered" ? "ol" : "ul");
    var lines = String(text || "").split(/\n+/).map(function (line) { return line.trim(); }).filter(Boolean);
    if (!lines.length) lines = [""];
    lines.forEach(function (line, index) {
      var item = document.createElement("li");
      item.setAttribute("data-md-indent", "0");
      item.setAttribute("data-md-marker", type === "ordered" ? (index + 1) + "." : "-");
      if (line) {
        item.textContent = line;
      } else {
        item.appendChild(document.createElement("br"));
      }
      list.appendChild(item);
    });
    return list;
  }

  function previousVisualBlock(block) {
    var node = block.previousElementSibling;
    while (node && !isVisualBlockElement(node)) node = node.previousElementSibling;
    return node;
  }

  function nextVisualBlock(block) {
    var node = block.nextElementSibling;
    while (node && !isVisualBlockElement(node)) node = node.nextElementSibling;
    return node;
  }

  function handleVisualKeydown(event) {
    if (visualEditorCore && visualEditorCore.isComposing(event)) return;
    if (!visualSlashMenu.classList.contains("hidden")) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        moveVisualSlash(1);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        moveVisualSlash(-1);
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        runVisualSlashSelection();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        closeVisualSlash();
        return;
      }
      if (event.key === "Backspace") {
        if (state.visualSlashQuery) {
          event.preventDefault();
          state.visualSlashQuery = state.visualSlashQuery.slice(0, -1);
          state.visualSlashIndex = 0;
          renderVisualSlashMenu(state.visualSlashQuery);
        } else {
          closeVisualSlash();
        }
        return;
      }
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        state.visualSlashQuery += event.key.toLowerCase();
        state.visualSlashIndex = 0;
        renderVisualSlashMenu(state.visualSlashQuery);
        return;
      }
    }

    var mod = event.ctrlKey || event.metaKey;
    if (mod && !event.shiftKey && event.key.toLowerCase() === "n") {
      event.preventDefault();
      createNewDocument();
      return;
    }
    if (mod && !event.shiftKey && event.key.toLowerCase() === "o") {
      event.preventDefault();
      handleImportClick();
      return;
    }
    if (mod && !event.shiftKey && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undoHistory();
      return;
    }
    if ((mod && event.key.toLowerCase() === "y") || (mod && event.shiftKey && event.key.toLowerCase() === "z")) {
      event.preventDefault();
      redoHistory();
      return;
    }
    if (mod && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openCommandPalette();
      return;
    }
    if (mod && event.key === ",") {
      event.preventDefault();
      openSettings();
      return;
    }
    if (runVisualCodeKey(event)) { event.preventDefault(); return; }
    if (!mod && runVisualBlockInput(event)) { event.preventDefault(); return; }
    if (!mod && !event.altKey && /^(Enter|Backspace|Delete)$/.test(event.key) && handleVisualParagraphKey(event)) {
      event.preventDefault(); return;
    }
    if (!mod && event.key === "Enter" && !event.shiftKey && handleVisualListEnter()) {
      event.preventDefault();
      return;
    }
    if (!mod && event.key === "Enter" && !event.shiftKey && handleVisualQuoteEnter()) {
      event.preventDefault();
      return;
    }
    if (!mod && event.key === "Tab" && handleVisualListIndent(event.shiftKey)) {
      event.preventDefault();
      return;
    }
    if (!mod && event.key === "Tab" && handleVisualTableTab(event.shiftKey)) {
      event.preventDefault();
      return;
    }
    if (mod && event.key.toLowerCase() === "b") {
      event.preventDefault();
      document.execCommand("bold");
      handleVisualInput();
      flushHistory("visual-inline-key");
      return;
    }
    if (mod && event.key.toLowerCase() === "i") {
      event.preventDefault();
      document.execCommand("italic");
      handleVisualInput();
      flushHistory("visual-inline-key");
      return;
    }
    if (mod && event.shiftKey && event.key.toLowerCase() === "x") {
      event.preventDefault();
      document.execCommand("strikeThrough");
      handleVisualInput();
      flushHistory("visual-inline-key");
      return;
    }
    if (mod && event.shiftKey && event.key.toLowerCase() === "h") {
      event.preventDefault();
      wrapVisualSelection("mark");
      handleVisualInput();
      flushHistory("visual-inline-key");
      return;
    }
    if (mod && !event.shiftKey && event.key.toLowerCase() === "e") {
      event.preventDefault();
      dispatchCommand("code");
      return;
    }
    if (mod && event.key === "0") {
      event.preventDefault();
      document.execCommand("formatBlock", false, "p");
      handleVisualInput();
      return;
    }
    if (mod && event.key === "1") {
      event.preventDefault();
      document.execCommand("formatBlock", false, "h1");
      handleVisualInput();
      return;
    }
    if (mod && event.key === "2") {
      event.preventDefault();
      document.execCommand("formatBlock", false, "h2");
      handleVisualInput();
      return;
    }
    if (mod && event.key === "3") {
      event.preventDefault();
      document.execCommand("formatBlock", false, "h3");
      handleVisualInput();
      return;
    }
    if (mod && event.key === "4") {
      event.preventDefault();
      document.execCommand("formatBlock", false, "h4");
      handleVisualInput();
      return;
    }
    if (mod && event.key === "5") {
      event.preventDefault();
      document.execCommand("formatBlock", false, "h5");
      handleVisualInput();
      return;
    }
    if (mod && event.key === "6") {
      event.preventDefault();
      document.execCommand("formatBlock", false, "h6");
      handleVisualInput();
      return;
    }
    if (mod && event.shiftKey && event.key.toLowerCase() === "q") {
      event.preventDefault();
      dispatchCommand("quote");
      return;
    }
    if (mod && event.shiftKey && isShortcutKey(event, "7", "&")) {
      event.preventDefault();
      dispatchCommand("ordered");
      return;
    }
    if (mod && event.shiftKey && isShortcutKey(event, "8", "*")) {
      event.preventDefault();
      dispatchCommand("bullet");
      return;
    }
    if (mod && event.shiftKey && isShortcutKey(event, "9", "(")) {
      event.preventDefault();
      dispatchCommand("task");
      return;
    }
    if (event.key.length === 1 && !mod && !event.altKey && runVisualAutoPair(event)) {
      event.preventDefault(); return;
    }
    if (event.key === "Backspace" && runVisualAutoPairBackspace(event)) {
      event.preventDefault(); return;
    }
    if (event.key === " " && runVisualMarkdownShortcut()) {
      event.preventDefault();
      return;
    }
    if (event.key.length === 1 && !mod && !event.altKey && runVisualInlineAutoConvert(event.key)) {
      event.preventDefault();
      return;
    }
    if (!mod && !event.altKey && event.key === "/" && isVisualAtEmptyBlock()) {
      event.preventDefault();
      openVisualSlash();
    }
  }

  function runVisualAutoPair(event) {
    if (event.key !== "Backspace" && !/^[()[\]{}"']$/.test(event.key)) return false;
    var enabled = state.settings && state.settings.autoPair !== false && state.settings.autoPairBrackets !== false;
    return visualEditorCore.dispatch("auto-pair", function () {
      if (!visualEditorCore.autoPair(event, enabled)) return false;
      if (/^[)\]}]$/.test(event.key)) runVisualInlineAutoConvert("");
      syncAndRefreshPreview(); flushHistory("visual-auto-pair");
      return true;
    });
  }

  function runVisualAutoPairBackspace(event) {
    return runVisualAutoPair(event);
  }

  function runVisualBlockInput(event) {
    if (state.mode !== "write" || event.ctrlKey || event.metaKey || event.altKey) return false;
    if (event.key !== "Enter" || event.shiftKey) return false;
    var block = getVisualBlockFromSelection();
    if (!block || !/^(P|DIV)$/.test(block.tagName) || !isSelectionAtVisualBlockEnd(block)) return false;
    var marker = block.textContent.replace(/\u00a0/g, " ").trim();
    var fence = parseMarkdownFenceStart(marker), rule = parseMarkdownThematicBreak(marker);
    var previous = block.previousElementSibling;
    var tableLines = previous && /^(P|DIV)$/.test(previous.tagName) ? [previous.textContent, marker] : null;
    var mathBlocks = [], body = [];
    if (marker === "$$") {
      var cursor = previous;
      while (cursor && /^(P|DIV)$/.test(cursor.tagName)) {
        mathBlocks.unshift(cursor);
        if (cursor.textContent.trim() === "$$") break;
        body.unshift(cursor.textContent); cursor = cursor.previousElementSibling;
      }
      if (!cursor || cursor.textContent.trim() !== "$$") mathBlocks = [];
    }
    if (/^\$\$.+\$\$$/.test(marker)) { mathBlocks = [block]; body = [marker.slice(2, -2)]; }
    var table = tableLines && isTableStart(tableLines, 0);
    if (!fence && !rule && !table && !mathBlocks.length) return false;
    return visualEditorCore.dispatch("block-input", function () {
      var holder = document.createElement("div"), target, last = block;
      if (fence) {
        var info = normalizeMarkdownFenceInfo(fence.info || "", fence.marker);
        holder.innerHTML = renderCodeBlock("", getMarkdownFenceLanguage(info), "", info, fence.marker);
        target = holder.querySelector(".code-line") || holder.querySelector("code");
      } else if (rule) {
        holder.innerHTML = renderMarkdownThematicBreak(rule.raw);
      } else if (table) {
        var cells = splitTableRow(tableLines[0]);
        tableLines.push("| " + cells.map(function () { return ""; }).join(" | ") + " |");
        holder.innerHTML = renderTable(tableLines, state.lastParse.references || {}, state.lastParse.footnotes || {}, createMarkdownRenderContext());
        last = previous; target = holder.querySelector("tbody td");
      } else {
        holder.innerHTML = renderMathBlock(body.join("\n")); last = mathBlocks[0];
      }
      var fragment = document.createDocumentFragment();
      while (holder.firstChild) fragment.appendChild(holder.firstChild);
      if (!target) {
        target = makeVisualElement("p", ""); fragment.appendChild(target);
      }
      if (mathBlocks.length && !fence && !rule && !table) mathBlocks.slice(1).forEach(function (node) { node.remove(); });
      if (last !== block) block.remove();
      last.replaceWith(fragment);
      finishVisualStructure("visual-block-input", target, 0);
      return true;
    });
  }

  function caretInsideVisualFence() {
    var context = window.EditorCore.code.context(preview);
    return context ? context.pre : null;
  }

  function insertIntoVisualFence(text) {
    return visualEditorCore.dispatch("code-paste", function () {
      return applyVisualStructureResult(window.EditorCore.code.insert(preview, text), "visual-code-paste");
    });
  }

  function runVisualCodeKey(event) {
    if (state.mode !== "write" || event.key.length !== 1 && !/^(Enter|Tab|Backspace|Delete|ArrowUp|ArrowDown)$/.test(event.key) || !caretInsideVisualFence()) return false;
    return visualEditorCore.dispatch("code-" + event.key.toLowerCase(), function () {
      return applyVisualStructureResult(window.EditorCore.code.key(preview, event, {
        indentSize: state.settings && state.settings.codeIndent,
        autoPair: state.settings && state.settings.autoPair !== false && state.settings.autoPairBrackets !== false,
        autoIndent: state.settings && state.settings.alignIndent !== false,
        shiftIndent: state.settings && state.settings.codeShiftIndent !== false
      }), "visual-code-key");
    });
  }

  function runVisualInlineAutoConvert(trigger) {
    if (state.mode !== "write") return false;
    if (trigger && !/^[*~`=$)\]_>]$/.test(trigger)) return false;
    return visualEditorCore.dispatch("inline-convert", function () {
      var changed = window.EditorCore.convertInline(preview, trigger, function (source) {
        return renderInline(source, state.lastParse.references || {}, state.lastParse.footnotes || {}, createMarkdownRenderContext());
      });
      if (!changed) return false;
      syncAndRefreshPreview();
      setSaveStatus("edited"); flushHistory("visual-inline-convert");
      return true;
    });
  }

  function runVisualMarkdownShortcut() {
    if (state.mode !== "write") return false;
    var block = getVisualBlockFromSelection();
    if (!block || !canTransformVisualShortcutBlock(block) || !isSelectionAtVisualBlockEnd(block)) return false;
    var marker = block.textContent.replace(/\u00a0/g, " ").trim();
    if (block.tagName === "LI" && /^\[[ xX]\]$/.test(marker) && !getDirectTaskCheckbox(block)) {
      return visualEditorCore.dispatch("task-shortcut", function () {
        var template = createVisualBlock("task").querySelector('input[type="checkbox"]');
        template.checked = marker.charAt(1).toLowerCase() === "x";
        while (block.firstChild) block.removeChild(block.firstChild);
        block.appendChild(template);
        finishVisualStructure("visual-task-shortcut", block, 0); return true;
      });
    }
    var next = null;
    if (/^#{1,6}$/.test(marker)) {
      next = document.createElement("h" + marker.length);
    } else if (/^(?:[-+*])$/.test(marker)) {
      next = createVisualBlock("bullet");
      next.querySelector("li").setAttribute("data-md-marker", marker);
    } else if (/^\d+[.)]$/.test(marker)) {
      next = createVisualBlock("ordered");
      setVisualOrderedListStart(next, marker);
      var firstOrderedItem = next.querySelector("li");
      if (firstOrderedItem) firstOrderedItem.setAttribute("data-md-marker", marker);
    } else if (marker === ">") {
      next = createVisualBlock("quote");
    } else if (parseMarkdownThematicBreak(marker)) {
      next = document.createElement("hr");
    } else if (/^- \[[ xX]\]$/.test(marker)) {
      next = createVisualBlock("task");
    } else if (/^```$/.test(marker)) {
      next = createVisualBlock("codeblock");
    }
    if (!next) return false;
    var editableLeaf = /^(P|H[1-6]|LI|PRE|TD|TH)$/.test(next.tagName) ? next : next.querySelector("p, li, pre, td, th");
    block.replaceWith(next);
    focusVisualBlock(next);
    hideVisualBlockToolbar();
    hideVisualTableToolbar();
    hideVisualReferencePopover();
    hideVisualWikiPopover();
    hideVisualKbdPopover();
    hideVisualFrontmatterPopover();
    hideVisualFootnotePopover();
    hideVisualCalloutPopover();
    hideVisualImagePopover();
    hideVisualCodeToolbar();
    hideVisualMathPopover();
    hideVisualDiagramPopover();
    hideVisualInlineToolbar();
    syncAndRefreshPreview();
    if (editableLeaf) window.EditorCore.selection.place(preview, editableLeaf, 0);
    setSaveStatus("edited");
    flushHistory("visual-shortcut");
    return true;
  }

  function canTransformVisualShortcutBlock(block) {
    if (!/^(P|DIV|LI)$/i.test(block.nodeName)) return false;
    return !block.querySelector("a, table, pre, code, img, input, button");
  }

  function isSelectionAtVisualBlockEnd(block) {
    var selection = window.getSelection();
    if (!selection || !selection.anchorNode || !selection.isCollapsed || !block.contains(selection.anchorNode)) return false;
    var range = selection.getRangeAt(0).cloneRange();
    range.selectNodeContents(block);
    range.setStart(selection.anchorNode, selection.anchorOffset);
    return !range.toString().trim();
  }

  function getVisualListItemFromSelection() {
    var selection = window.getSelection();
    var node = selection && selection.anchorNode && preview.contains(selection.anchorNode)
      ? (selection.anchorNode.nodeType === Node.TEXT_NODE ? selection.anchorNode.parentElement : selection.anchorNode)
      : null;
    if (!node && state.visualBlock && preview.contains(state.visualBlock)) node = state.visualBlock;
    var item = node && node.closest ? node.closest("li") : null;
    if (!item || !preview.contains(item) || item.closest("table, pre, .md-footnotes")) return null;
    return item;
  }

  function getVisualListIndent(item) {
    var value = Number(item.getAttribute("data-md-indent"));
    if (Number.isFinite(value) && value >= 0) return value;
    var margin = parseFloat(item.style.marginLeft || "0");
    return Math.max(0, Math.round((Number.isFinite(margin) ? margin : 0) / 18));
  }

  function setVisualListIndent(item, indent) {
    var next = Math.max(0, Math.min(8, indent));
    item.setAttribute("data-md-indent", String(next));
    item.style.marginLeft = next ? (next * 18) + "px" : "";
  }

  function getVisualListItemText(item) {
    var clone = item.cloneNode(true);
    Array.prototype.forEach.call(clone.querySelectorAll("input, ul, ol, button"), function (node) {
      node.remove();
    });
    return cleanVisualText(clone.textContent);
  }

  function getDirectTaskCheckbox(item) {
    if (!item || !item.childNodes) return null;
    for (var index = 0; index < item.childNodes.length; index += 1) {
      var child = item.childNodes[index];
      if (child.nodeType === Node.ELEMENT_NODE &&
          child.tagName.toLowerCase() === "input" &&
          (child.getAttribute("type") || "").toLowerCase() === "checkbox") {
        return child;
      }
    }
    return null;
  }

  function createVisualListItemLike(item) {
    var next = document.createElement("li");
    setVisualListIndent(next, getVisualListIndent(item));
    next.setAttribute("data-md-marker", getNextVisualListMarker(item));
    if (item.classList.contains("task-item") || getDirectTaskCheckbox(item)) {
      next.className = "task-item";
      var checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "task-check";
      next.appendChild(checkbox);
      next.appendChild(document.createTextNode(""));
    } else {
      next.appendChild(document.createTextNode(""));
    }
    return next;
  }

  function getNextVisualListMarker(item) {
    var marker = normalizeListMarker(item && item.getAttribute("data-md-marker") || "") || getFallbackListMarker(item);
    return getNextMarkdownOrderedListMarker(marker) || marker;
  }

  function setVisualOrderedListStart(list, marker) {
    if (!list || !list.tagName || list.tagName.toLowerCase() !== "ol") return;
    var start = getMarkdownOrderedListStart(marker);
    if (start > 1) {
      list.setAttribute("start", String(start));
    } else {
      list.removeAttribute("start");
    }
  }

  function getFallbackListMarker(item) {
    return item.parentElement && item.parentElement.tagName.toLowerCase() === "ol" ? "1." : "-";
  }

  function rememberEditorSelection() {
    if (state.mode === "write" && visualInputPending) return;
    var current = state.history[state.historyIndex];
    if (!current || current.markdown !== input.value) return;
    current.selectionStart = input.selectionStart || 0;
    current.selectionEnd = input.selectionEnd || 0;
    current.sourceDirection = input.selectionDirection || "none";
    if (state.mode === "write") {
      var selection = window.EditorCore.selection.capture(preview);
      if (selection) current.visualSelection = selection;
    }
  }

  function initializeEditorCore() {
    if (!window.EditorCore) throw new Error("EditorCore asset missing");
    visualEditorCore = window.EditorCore.create({
      root: preview,
      sourceAdapter: {
        read: function () { return input.value; },
        didInput: handleVisualInput,
        beforeEdit: function (reason) {
          flushHistory(reason + "-before"); rememberEditorSelection();
          if (reason === "composition") visualCompositionHtml = getPreviewHtmlForMarkdown();
        },
        cancelPending: function () { visualInputPending = true; window.clearTimeout(state.visualTimer); window.clearTimeout(state.historyTimer); window.clearTimeout(state.saveTimer); },
        flush: function () {
          window.clearTimeout(state.visualTimer);
          if (visualCompositionHtml !== null) {
            var compositionChanged = visualCompositionHtml !== getPreviewHtmlForMarkdown();
            visualCompositionHtml = null;
            if (!compositionChanged) { visualInputPending = false; return; }
            var code = caretInsideVisualFence();
            if (code) code.removeAttribute("data-hl-state");
          }
          if (state.mode !== "write" || state.rendering || !visualInputPending) return;
          if (state.sourceBlock) spliceSourceBlockText();
          else syncMarkdownFromPreview();
        }
      },
      onCommit: function (snapshot, reason) {
        if (reason === "composition") { updateAll({ preservePreview: true }); flushHistory("composition"); }
      }
    });
    sourceEditorCore = window.EditorCore.create({
      root: input,
      sourceAdapter: {
        read: function () { return input.value; },
        beforeEdit: function (reason) { flushHistory(reason + "-before"); rememberEditorSelection(); },
        cancelPending: function () { cancelSourceRefresh(); window.clearTimeout(state.historyTimer); window.clearTimeout(state.saveTimer); },
        flush: function () { flushSourceRefresh(); }
      },
      onCommit: function (snapshot, reason) {
        if (reason === "composition") { updateAll(); scheduleSave(); flushHistory("composition"); }
      }
    });
    preview.addEventListener("keydown", function (event) {
      if (!visualEditorCore.isComposing(event)) rememberEditorSelection();
    }, true);
    input.addEventListener("keydown", function (event) {
      if (!sourceEditorCore.isComposing(event)) rememberEditorSelection();
    }, true);
    preview.addEventListener("beforeinput", function (event) {
      if (!visualEditorCore.isComposing(event)) rememberEditorSelection();
    });
  }

  function flushEditorInput() {
    if (visualEditorCore) visualEditorCore.flush("boundary");
    if (sourceEditorCore) sourceEditorCore.flush("boundary");
    flushSourceRefresh();
  }

  function finishVisualStructure(reason, target, offset) {
    syncAndRefreshPreview();
    if (target && preview.contains(target)) window.EditorCore.selection.place(preview, target, offset || 0);
    setSaveStatus("edited");
    flushHistory(reason);
  }

  function handleVisualListEnter() {
    return visualEditorCore.dispatch("list-enter", applyVisualListEnter);
  }

  function applyVisualListEnter() {
    var item = getVisualListItemFromSelection();
    if (!item) return false;
    var list = item.parentElement;
    if (!list || !/^(UL|OL)$/i.test(list.nodeName)) return false;
    var selection = window.getSelection();
    if (!selection || !selection.rangeCount) return false;
    var range = selection.getRangeAt(0);
    if (!item.contains(range.startContainer) || !item.contains(range.endContainer)) return false;
    var target;
    if (!getVisualListItemText(item)) {
      // Preserve following items when exiting in the middle of a list.
      var remainder = list.cloneNode(false);
      while (item.nextSibling) remainder.appendChild(item.nextSibling);
      var parentItem = list.parentElement;
      if (parentItem && parentItem.tagName === "LI") {
        target = createVisualListItemLike(parentItem);
        parentItem.parentNode.insertBefore(target, parentItem.nextSibling);
        if (remainder.childNodes.length) target.appendChild(remainder);
        item.remove();
        if (!list.children.length) list.remove();
      } else {
        var parent = list.parentNode;
        target = makeVisualElement("p", "");
        parent.insertBefore(target, list.nextSibling);
        if (remainder.childNodes.length) parent.insertBefore(remainder, target.nextSibling);
        item.remove();
        if (!list.children.length) list.remove();
      }
    } else {
      target = createVisualListItemLike(item);
      if (!window.EditorCore.splitLeaf(preview, item, target)) return false;
    }
    finishVisualStructure("visual-list-enter", target, 0);
    return true;
  }




  function handleVisualTableTab(backwards) {
    return visualEditorCore.dispatch("table-tab", function () {
      return applyVisualStructureResult(window.EditorCore.structures.tableTab(preview, backwards), "visual-table-tab");
    });
  }

  function handleVisualQuoteEnter() {
    return visualEditorCore.dispatch("quote-enter", function () {
      if (state.mode !== "write") return false;
      var block = getVisualBlockFromSelection();
      if (!block || !preview.contains(block) || block.closest("li, table, pre")) return false;
      var quote = block.closest("blockquote");
      if (!quote || !preview.contains(quote)) return false;
      var target;
      if (!getVisualListItemText(block)) {
        target = makeVisualElement("p", "");
        var remainder = quote.cloneNode(false);
        while (block.nextSibling) remainder.appendChild(block.nextSibling);
        var parent = quote.parentNode;
        parent.insertBefore(target, quote.nextSibling);
        if (remainder.childNodes.length) parent.insertBefore(remainder, target.nextSibling);
        block.remove();
        if (!quote.children.length) quote.remove();
      } else {
        target = document.createElement(/^(H[1-6])$/i.test(block.nodeName) ? block.nodeName : "p");
        if (!window.EditorCore.splitLeaf(preview, block, target)) return false;
      }
      finishVisualStructure("visual-quote-enter", target, 0);
      return true;
    });
  }

  function handleVisualListIndent(outdent) {
    return visualEditorCore.dispatch("list-indent", function () {
      return applyVisualStructureResult(window.EditorCore.structures.listIndent(preview, outdent), "visual-list-indent");
    });
  }

  function holdRenderedInlineAtSelection() {
    var selection = window.getSelection();
    var node = selection && selection.anchorNode;
    var element = node && (node.nodeType === 1 ? node : node.parentElement);
    var inline = element && element.closest(RAW_INLINE_SELECTOR);
    state.sourceInlineCooldown = inline && preview.contains(inline) ? { el: inline, active: true } : null;
  }

  function handleVisualParagraphKey(event) {
    return visualEditorCore.dispatch("paragraph-" + event.key.toLowerCase(), function () {
      // Split rendered inline elements so their delimiters and destinations
      // stay attached to their content. A raw span would split the syntax and
      // its later commit would replace the new caret's DOM nodes.
      var formatted = event.key === "Enter" && !event.shiftKey && state.sourceInline;
      if (formatted) { commitSourceInline(); rememberEditorSelection(); }
      var handled = applyVisualStructureResult(window.EditorCore.structures.listKey(preview, event, { createItem: createVisualListItemLike }) || window.EditorCore.structures.tableKey(preview, event) || window.EditorCore.structures.paragraphKey(preview, event), "visual-structure-key");
      if (formatted && handled) holdRenderedInlineAtSelection();
      return handled;
    });
  }

  function applyVisualStructureResult(result, reason) {
    if (!result) return false;
    if (result.changed) {
      syncAndRefreshPreview();
    }
    if (result.bookmark) window.EditorCore.selection.restore(preview, result.bookmark);
    if (result.target) window.EditorCore.selection.place(preview, result.target, result.offset || 0);
    if (result.changed) {
      setSaveStatus("edited");
      flushHistory(reason);
    }
    // Navigation and empty insertion boundaries may change only the caret.
    // Preserve that destination even when the next input has no beforeinput.
    rememberEditorSelection();
    return true;
  }

  function isPlainUrlText(value) {
    var trimmed = String(value || "").trim();
    if (!trimmed || /\s/.test(trimmed)) return false;
    return /^(?:https?:\/\/|www\.)[^\s]+$/i.test(trimmed);
  }

  function normalizePastedUrl(value) {
    var trimmed = String(value || "").trim();
    if (/^www\./i.test(trimmed)) return "https://" + trimmed;
    return trimmed;
  }

  function handleVisualPaste(event) {
    var clipboard = event.clipboardData;
    if (!clipboard) return;
    var html = clipboard.getData("text/html");
    var text = clipboard.getData("text/plain");
    if (caretInsideVisualFence()) {
      if (visualEditorCore.isComposing(event)) return;
      event.preventDefault();
      insertIntoVisualFence(text);
      return;
    }
    if (html) return;
    if (!text) return;
    if (isPlainUrlText(text)) {
      var selection = window.getSelection();
      if (selection && selection.rangeCount && preview.contains(selection.anchorNode)) {
        event.preventDefault();
        state.sourceViewHoldUntil = Date.now() + 450;
        var anchor = document.createElement("a");
        anchor.setAttribute("href", normalizePastedUrl(text));
        if (selection.isCollapsed) {
          anchor.textContent = text;
          var caretRange = selection.getRangeAt(0);
          caretRange.deleteContents();
          caretRange.insertNode(anchor);
          var afterRange = document.createRange();
          afterRange.setStartAfter(anchor);
          afterRange.collapse(true);
          selection.removeAllRanges();
          selection.addRange(afterRange);
        } else {
          var wrapRange = selection.getRangeAt(0);
          anchor.appendChild(wrapRange.extractContents());
          wrapRange.insertNode(anchor);
          wrapRange.setStartAfter(anchor);
          wrapRange.collapse(true);
          selection.removeAllRanges();
          selection.addRange(wrapRange);
        }
        syncAndRefreshPreview();
        setSaveStatus("edited");
        flushHistory("visual-paste-link");
        return;
      }
    }
    event.preventDefault();
    document.execCommand("insertText", false, text);
    handleVisualInput();
  }

  function syncAndRefreshPreview(options) {
    options = options || {};
    // The source projection and derived views can share the new parse.
    var parsed = syncMarkdownFromPreview(options.forceSerialize, true);
    updateAll({ preservePreview: !options.replacePreview, parsed: parsed });
  }

  function syncMarkdownFromPreview(forceSerialize, refreshingPreview) {
    visualInputPending = false;
    if (state.rendering) return;
    // Browser input can finish moving the caret after dispatching input.
    // Repair code rows during synchronization, after that operation completes.
    window.EditorCore.code.reconcileInput(preview);
    var markdown = forceSerialize !== true && visualSourceProjection && !Object.keys(state.referenceEdits || {}).length ? visualSourceProjection.patch(input.value) : null;
    if (visualSourceProjection && visualSourceProjection.isDisposed()) visualSourceProjection = null;
    if (markdown === null || markdown === false) {
      markdown = htmlToMarkdown(getPreviewHtmlForMarkdown());
      markdown = appendPreservedMarkdownDefinitions(markdown, state.lastParse);
      if (visualSourceProjection) visualSourceProjection.dispose();
      visualSourceProjection = null;
    }
    state.referenceEdits = {};
    if (!markdown.trim()) markdown = "";
    var parsed = null;
    if (markdown !== input.value) {
      input.value = markdown;
      parsed = parseMarkdown(markdown);
      state.lastParse = parsed;
      if (!refreshingPreview) {
        renderDocumentPanels(parsed);
        updateStats();
        updateSearch(false);
      }
      scheduleSave();
      if (!state.historyPending) queueHistory("visual");
    }
    // A structural edit can leave the source unchanged (an empty paragraph),
    // while still replacing mapped DOM nodes needed by the next insertion.
    if (!visualSourceProjection) visualSourceProjection = createVisualSourceProjection();
    if (!refreshingPreview) highlightCodeBlocksInPreview();
    return parsed;
  }

  function createVisualSourceProjection() {
    if (!state.lastParse || !window.EditorCore.source) return null;
    var blocks = state.lastParse.blocks.filter(function (block) { return block.type !== "footnote"; });
    return window.EditorCore.source.createProjection(preview, input.value, blocks, function (value) {
      if (typeof value === "string") return htmlToMarkdown(value);
      var clone = value.cloneNode(true), checks = value.querySelectorAll('input[type="checkbox"]');
      clone.querySelectorAll('input[type="checkbox"]').forEach(function (checkbox, index) {
        if (checks[index].checked) checkbox.setAttribute("checked", ""); else checkbox.removeAttribute("checked");
      });
      return htmlToMarkdown(clone.outerHTML);
    }, { isAuxiliary: function (node) { return node.classList.contains("md-footnotes"); } });
  }

  function getPreviewHtmlForMarkdown() {
    var clone = preview.cloneNode(true);
    var liveChecks = preview.querySelectorAll("input[type=\"checkbox\"]");
    clone.querySelectorAll("input[type=\"checkbox\"]").forEach(function (checkbox, index) {
      if (liveChecks[index] && liveChecks[index].checked) {
        checkbox.setAttribute("checked", "");
      } else {
        checkbox.removeAttribute("checked");
      }
    });
    return clone.innerHTML;
  }

  function isVisualAtEmptyBlock() {
    var selection = window.getSelection();
    if (!selection || !selection.anchorNode || !preview.contains(selection.anchorNode)) return false;
    var node = selection.anchorNode.nodeType === Node.TEXT_NODE ? selection.anchorNode.parentElement : selection.anchorNode;
    while (node && node !== preview && !/^(P|H[1-6]|LI|BLOCKQUOTE|DIV)$/i.test(node.nodeName)) {
      node = node.parentElement;
    }
    return !node || node === preview || !node.textContent.trim();
  }

  function getVisualBlockFromSelection() {
    var selection = window.getSelection();
    if (!selection || !selection.anchorNode || !preview.contains(selection.anchorNode)) return null;
    var node = selection.anchorNode.nodeType === Node.TEXT_NODE ? selection.anchorNode.parentElement : selection.anchorNode;
    while (node && node !== preview && !/^(P|H[1-6]|LI|BLOCKQUOTE|PRE|TABLE|DIV)$/i.test(node.nodeName)) {
      node = node.parentElement;
    }
    return node && node !== preview ? node : null;
  }

  function openVisualSlash() {
    var block = getVisualBlockFromSelection();
    if (!block || !isVisualAtEmptyBlock()) return;
    hideVisualBlockToolbar();
    hideVisualTableToolbar();
    hideVisualReferencePopover();
    hideVisualWikiPopover();
    hideVisualKbdPopover();
    hideVisualFrontmatterPopover();
    hideVisualFootnotePopover();
    hideVisualCalloutPopover();
    hideVisualImagePopover();
    hideVisualCodeToolbar();
    hideVisualMathPopover();
    hideVisualInlineToolbar();
    state.visualSlashBlock = block;
    state.visualSlashIndex = 0;
    state.visualSlashQuery = "";
    renderVisualSlashMenu(state.visualSlashQuery);
    positionVisualSlash(block);
    visualSlashMenu.classList.remove("hidden");
  }

  function renderVisualSlashMenu(query) {
    var items = getSlashItems(query);
    if (!items.length) {
      visualSlashMenu.innerHTML = "<div class=\"muted-line\">No command</div>";
      return;
    }
    state.visualSlashIndex = Math.min(state.visualSlashIndex, items.length - 1);
    visualSlashMenu.innerHTML = items.map(function (item, index) {
      return "<button class=\"slash-item" + (index === state.visualSlashIndex ? " active" : "") + "\" data-id=\"" + item.id +
        "\"><span class=\"slash-key\">" + item.key + "</span><span>" + item.label + "</span></button>";
    }).join("");
    visualSlashMenu.querySelectorAll("[data-id]").forEach(function (button) {
      button.addEventListener("mousedown", function (event) {
        event.preventDefault();
        runVisualSlashCommand(button.getAttribute("data-id"));
      });
    });
  }

  function positionVisualSlash(block) {
    var pane = preview.parentElement;
    var blockRect = block.getBoundingClientRect();
    var paneRect = pane.getBoundingClientRect();
    var left = Math.max(12, Math.min(paneRect.width - 278, blockRect.left - paneRect.left));
    var top = Math.max(12, Math.min(paneRect.height - 360, blockRect.bottom - paneRect.top + pane.scrollTop + 8));
    visualSlashMenu.style.left = left + "px";
    visualSlashMenu.style.top = top + "px";
  }

  function moveVisualSlash(direction) {
    var items = getSlashItems(state.visualSlashQuery);
    if (!items.length) return;
    state.visualSlashIndex = (state.visualSlashIndex + direction + items.length) % items.length;
    renderVisualSlashMenu(state.visualSlashQuery);
  }

  function runVisualSlashSelection() {
    var items = getSlashItems(state.visualSlashQuery);
    var item = items[state.visualSlashIndex];
    if (item) runVisualSlashCommand(item.id);
  }

  function runVisualSlashCommand(id) {
    var block = state.visualSlashBlock || getVisualBlockFromSelection();
    if (!block || !preview.contains(block)) return;
    var next = createVisualBlock(id);
    if (!next) return;
    block.replaceWith(next);
    closeVisualSlash();
    focusVisualBlock(next);
    syncMarkdownFromPreview();
    renderMathInPreview();
    flushHistory("visual-slash");
  }

  function closeVisualSlash() {
    visualSlashMenu.classList.add("hidden");
    state.visualSlashBlock = null;
    state.visualSlashIndex = 0;
    state.visualSlashQuery = "";
  }

  function getSlashItems(query) {
    var needle = String(query || "").toLowerCase();
    return blockCommands.filter(function (command) {
      return !needle || command.label.toLowerCase().indexOf(needle) !== -1 || command.id.indexOf(needle) !== -1;
    });
  }

  function createVisualBlock(id) {
    if (id === "paragraph") return makeVisualElement("p", "");
    if (id === "h1") return makeVisualElement("h1", "");
    if (id === "h2") return makeVisualElement("h2", "");
    if (id === "h3") return makeVisualElement("h3", "");
    if (id === "quote") {
      var quote = document.createElement("blockquote");
      quote.appendChild(makeVisualElement("p", ""));
      return quote;
    }
    if (id === "bullet" || id === "ordered") {
      var list = document.createElement(id === "ordered" ? "ol" : "ul");
      var item = document.createElement("li");
      item.setAttribute("data-md-indent", "0");
      item.setAttribute("data-md-marker", id === "ordered" ? "1." : "-");
      item.appendChild(document.createElement("br"));
      list.appendChild(item);
      return list;
    }
    if (id === "task") {
      var taskList = document.createElement("ul");
      var task = document.createElement("li");
      var checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "task-check";
      task.appendChild(checkbox);
      task.appendChild(document.createTextNode(" "));
      taskList.appendChild(task);
      return taskList;
    }
    if (id === "hr") return document.createElement("hr");
    if (id === "table") return markdownFragmentToVisual("| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |");
    if (id === "codeblock") return markdownFragmentToVisual("```text\n\n```");
    if (id === "math") return markdownFragmentToVisual("$$\nE = mc^2\n$$");
    if (id === "callout") return markdownFragmentToVisual("> [!NOTE]\n> ");
    if (id === "footnote") return markdownFragmentToVisual("Footnote[^note]\n\n[^note]: ");
    if (id === "frontmatter") return markdownFragmentToVisual("---\ntitle: " + docTitle.value + "\ntags: draft\n---");
    return makeVisualElement("p", "");
  }

  function markdownFragmentToVisual(markdown) {
    var container = document.createElement("div");
    container.innerHTML = parseMarkdown(markdown).html;
    return container.firstElementChild || makeVisualElement("p", "");
  }

  function makeVisualElement(tag, text) {
    var element = document.createElement(tag);
    element.textContent = text || "";
    return element;
  }

  function focusVisualBlock(block) {
    preview.focus();
    if (block && preview.contains(block)) state.visualBlock = block;
    var target = block;
    if (!/^(P|H[1-6]|LI|PRE|TD|TH)$/i.test(target.nodeName)) {
      target = block.querySelector("p, h1, h2, h3, li, pre, td, th") || block;
    }
    if (/^(TD|TH)$/.test(target.nodeName)) {
      window.EditorCore.selection.place(preview, target, window.EditorCore.selection.textLength(target));
      return;
    }
    var selection = window.getSelection();
    if (!selection) return;
    var range = document.createRange();
    range.selectNodeContents(target);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function handleDrop(event) {
    var files = Array.prototype.slice.call(event.dataTransfer.files || []);
    if (!files.length) return;
    var markdownFiles = files.filter(isDroppedMarkdownFile);
    var imageFiles = files.filter(isDroppedImageFile);
    var supportedFiles = files.filter(function (file) {
      return isDroppedMarkdownFile(file) || isDroppedImageFile(file);
    });
    if (!markdownFiles.length && !imageFiles.length) return;
    event.preventDefault();
    if (multiWindow && markdownFiles.length) {
      markdownFiles.forEach(function (file) {
        var open = /\.(md|markdown)$/i.test(file.name) ? state.settings.dropMd === "open" : state.settings.dropImport === "open";
        readFile(file, function (text) {
          openDocumentWindow({ fileName: file.name, markdown: text, importDraft: !open });
        });
      });
      imageFiles.forEach(insertImageFile);
      return;
    }
    var proceedWithDrop = function () {
      if (markdownFiles.length === 1 && supportedFiles.length === 1) {
        var file = markdownFiles[0];
        var isMd = /\.(md|markdown)$/i.test(file.name || "");
        var associate = isMd
          ? (state.settings ? state.settings.dropMd !== "import" : true)
          : (state.settings ? state.settings.dropImport === "open" : false);
        readFile(file, function (text) {
          applyDroppedMarkdown(text, file.name, associate);
        });
        return;
      }
      if (markdownFiles.length) {
        readDroppedFileParts(supportedFiles, function (parts) {
          confirmDiscardChanges().then(function (ok) { if (ok) applyCombinedDroppedFileParts(parts); });
        });
        return;
      }
      imageFiles.forEach(insertImageFile);
    };
    proceedWithDrop();
  }

  function isDroppedMarkdownFile(file) {
    return /\.(md|markdown|txt)$/i.test(file && file.name);
  }

  function isDroppedImageFile(file) {
    return /^image\//.test(file && file.type);
  }

  function applyDroppedMarkdown(text, fileName, associate, skipConfirm) {
    if (!skipConfirm) return confirmDiscardChanges().then(function (ok) {
      return ok ? applyDroppedMarkdown(text, fileName, associate, true) : false;
    });
    beginDocumentReplacement();
    input.value = String(text || "").replace(/\r\n?/g, "\n");
    docTitle.value = String(fileName || "Dropped file").replace(/\.(md|markdown|txt)$/i, "");
    updateAll();
    if (associate === false) {
      state.currentFileName = "";
      markDocumentPersisted("");
    } else {
      markDocumentPersisted(fileName || "", "");
    }
    clearNativeCurrentFile();
    adoptCurrentDocument();
    flushHistory("drop");
  }

  function readDroppedFileParts(files, done) {
    var parts = new Array(files.length);
    var remaining = files.length;
    if (!remaining) {
      done([]);
      return;
    }
    files.forEach(function (file, index) {
      var complete = function (part) {
        parts[index] = part;
        remaining -= 1;
        if (!remaining) done(parts.filter(Boolean));
      };
      if (isDroppedMarkdownFile(file)) {
        readFile(file, function (text) {
          complete({ fileName: file.name, markdown: String(text || "").replace(/\r\n?/g, "\n") });
        });
      } else if (isDroppedImageFile(file)) {
        readImageFileDataUrl(file, function (url) {
          complete({ fileName: file.name, markdown: createMarkdownImage(file.name || "image", url) });
        });
      } else {
        complete(null);
      }
    });
  }

  function applyCombinedDroppedFileParts(parts) {
    parts = (parts || []).filter(function (part) { return part && part.fileName; });
    if (!parts.length) return false;
    beginDocumentReplacement();
    input.value = createCombinedDroppedFilesMarkdown(parts);
    docTitle.value = "Dropped files";
    updateAll();
    markDocumentPersisted("Dropped files.md", "");
    clearNativeCurrentFile();
    adoptCurrentDocument();
    flushHistory("drop");
    setSaveStatus("droppedFilesMerged");
    return true;
  }

  function createCombinedDroppedFilesMarkdown(parts) {
    var sections = (parts || []).filter(function (part) { return part && part.fileName; }).map(function (part) {
      var title = normalizeMarkdownInlineText(part.fileName || "Dropped file") || "Dropped file";
      var markdown = String(part.markdown || "").replace(/\r\n?/g, "\n").trim();
      if (!markdown) markdown = "_Dropped file was empty._";
      return "## " + title + "\n\n" + markdown;
    });
    return "# Dropped files\n\n" + sections.join("\n\n");
  }

  function handleImport() {
    var file = fileInput.files && fileInput.files[0];
    if (!file) return;
    var skipConfirm = state.skipNextImportConfirm;
    state.skipNextImportConfirm = false;
    readFile(file, function (text) {
      applyImportedMarkdown(text, file.name, { skipConfirm: skipConfirm });
      fileInput.value = "";
    });
  }

  function handleBackupImport() {
    var file = backupInput.files && backupInput.files[0];
    if (!file) return;
    var skipConfirm = state.skipNextBackupConfirm;
    state.skipNextBackupConfirm = false;
    readFile(file, function (text) {
      applyWorkspaceBackup(text, file.name, { skipConfirm: skipConfirm });
      backupInput.value = "";
    });
  }

  function readFile(file, done) {
    var reader = new FileReader();
    reader.onload = function () {
      done(typeof reader.result === "string" ? reader.result : "");
    };
    reader.readAsText(file);
  }

  function insertImageFile(file, target) {
    var epoch = state.documentEpoch;
    var token = state.nativeFileToken;
    readImageFileDataUrl(file, function (url) {
      insertImageData(file.name, url, epoch, token, target);
    });
  }

  function insertImageData(fileName, url, epoch, token, target) {
    function isCurrent() {
      return epoch === state.documentEpoch && (!target || target.isCurrent());
    }
    if (!isCurrent()) return;
    if (!/^data:image\//i.test(url || "")) {
      setSaveStatus("imageReadFailed");
      return;
    }

    function insert(source) {
      if (!isCurrent()) return;
      // A Save As can move the document while FileReader or the native
      // image write is pending. Embed the bytes when the asset base changed.
      if (token !== state.nativeFileToken) source = url;
      var destination = applyImageSrcRules(source);
      if (isLocalDocumentImage(destination)) documentImageResources[destination] = url;
      var markdown = createMarkdownImage(fileName, destination);
      if (target) target.insert(markdown);
      else insertBlock(markdown);
      return true;
    }

    if (!(state.settings && state.settings.imageRefs) || !token || !hasNativeBridge()) { insert(url); return; }
    function store() { return callNativeBridge("storeDocumentImage", { token: token, fileName: fileName || "image.png", dataUrl: url }); }
    return store().then(function (result) {
      if (!isCurrent() || !result || !result.needsFolderAccess) return result;
      if (token !== state.nativeFileToken) return null;
      return authorizeDocumentImages().then(function (authorized) {
        return authorized && isCurrent() && token === state.nativeFileToken ? store() : null;
      });
    }).then(function (result) {
      if (result && result.complete === true && result.source) insert(result.source);
      else if (!result || result.canceled || result.needsFolderAccess) {
        if (insert(url)) setSaveStatus("imageEmbeddedWithoutFolder");
      } else {
        throw new Error("The image was not saved. Try embedding it instead.");
      }
    }).catch(function (error) {
      if (isCurrent()) setSaveStatus("imageInsertFailed", error.message);
    });
  }

  function readImageFileDataUrl(file, done) {
    var reader = new FileReader();
    reader.onload = function () {
      done(typeof reader.result === "string" ? reader.result : "");
    };
    reader.onerror = function () { setSaveStatus("imageReadFailed"); };
    reader.readAsDataURL(file);
  }

  function isLocalDocumentImage(source) {
    return !!source && !/^(?:data:|https?:|blob:|#)/i.test(source);
  }

  function documentImageSource(image) {
    return image.getAttribute("data-md-image-source") || image.getAttribute("src") || "";
  }

  function resolveDocumentImageResources(sources) {
    var token = state.nativeFileToken, epoch = state.documentEpoch;
    var missing = sources.filter(function (source) { return isLocalDocumentImage(source) && !documentImageResources[source]; });
    if (!missing.length) return Promise.resolve(documentImageResources);
    if (!token || !hasNativeBridge()) return Promise.resolve(documentImageResources);
    var key = token + "\u0000" + missing.slice().sort().join("\u0000");
    if (documentImageRequests[key]) return documentImageRequests[key];
    var requests = documentImageRequests;
    var request = callNativeBridge("resolveDocumentImages", { token: token, sources: missing }).then(function (result) {
      if (epoch !== state.documentEpoch || token !== state.nativeFileToken) return Object.create(null);
      Object.keys(result && result.resources || {}).forEach(function (source) {
        var data = result.resources[source];
        if (/^data:image\//i.test(data)) documentImageResources[source] = data;
      });
      if (result && Object.keys(result.resources || {}).length) saveNow();
      if (result && result.needsFolderAccess) setSaveStatus("imageFolderAccessRequired");
      else if (result && Object.keys(result.errors || {}).length) setSaveStatus("someLocalImagesUnavailable");
      return documentImageResources;
    });
    requests[key] = request.then(function (resources) {
      delete requests[key];
      return resources;
    }, function (error) {
      delete requests[key];
      throw error;
    });
    return requests[key];
  }

  function hydrateDocumentImages() {
    var epoch = state.documentEpoch, token = state.nativeFileToken;
    var images = Array.prototype.slice.call(preview.querySelectorAll("img"));
    var sources = images.map(documentImageSource).filter(isLocalDocumentImage);
    return resolveDocumentImageResources(sources).then(function (resources) {
      if (epoch !== state.documentEpoch || token !== state.nativeFileToken) return resources;
      images.forEach(function (image) {
        var source = documentImageSource(image);
        if (preview.contains(image) && resources[source]) {
          image.setAttribute("data-md-image-source", source);
          image.setAttribute("src", resources[source]);
        }
      });
      return resources;
    });
  }

  function authorizeDocumentImages() {
    if (!hasNativeBridge() || !state.nativeFileToken) {
      setSaveStatus("saveBeforeImageFolderAccess");
      return Promise.resolve(false);
    }
    var epoch = state.documentEpoch, token = state.nativeFileToken;
    return callNativeBridge("authorizeDocumentImages", { token: token }).then(function (result) {
      if (!result || result.canceled || !result.authorized || epoch !== state.documentEpoch || token !== state.nativeFileToken) return false;
      documentImageRequests = Object.create(null);
      documentImageResources = Object.create(null);
      return hydrateDocumentImages().then(function () { return true; });
    }).catch(function (error) { setSaveStatus("imageFolderAccessFailed", error.message); return false; });
  }

  function preparePortableHtmlExport(bare) {
    flushEditorInput();
    var epoch = state.documentEpoch, signature = documentSignature();
    return hydrateDocumentImages().then(function () {
      if (epoch !== state.documentEpoch || signature !== documentSignature()) throw new Error("The document changed while preparing export. Export again to include those changes.");
      return buildStandaloneHtmlExport(bare);
    });
  }

  function preparePortableMarkdown(markdown, token, knownResources, keepUnresolved) {
    var parsed = parseMarkdown(markdown), container = document.createElement("div");
    container.innerHTML = parsed.html;
    var sources = Array.prototype.map.call(container.querySelectorAll("img"), documentImageSource).filter(isLocalDocumentImage);
    var resourcePromise = token && token !== state.nativeFileToken && hasNativeBridge()
      ? callNativeBridge("resolveDocumentImages", { token: token, sources: sources.filter(function (source) { return !(knownResources && knownResources[source]); }) }).then(function (result) {
        var resources = Object.create(null);
        Object.keys(knownResources || {}).forEach(function (source) { resources[source] = knownResources[source]; });
        Object.keys(result && result.resources || {}).forEach(function (source) { resources[source] = result.resources[source]; });
        return resources;
      }) : resolveDocumentImageResources(sources);
    return resourcePromise.then(function (resources) {
      var missing = sources.filter(function (source) { return !resources[source]; });
      if (!keepUnresolved && missing.length) {
        throw new Error("Cannot create a portable copy: local image " + missing[0] + " is unavailable. Allow its document folder or embed it first.");
      }
      if (missing.length === sources.length) return markdown;
      // Only resource destinations change. Keep source spelling, fenced code,
      // inline code, reference labels, and unrelated whitespace intact.
      var newline = /\r\n/.test(markdown) ? "\r\n" : "\n";
      var fence = null;
      var output = markdown.replace(/\r\n?/g, "\n").split("\n").map(function (line) {
        var content = line.replace(/^(?: {0,3}>[ \t]?)+/, "").replace(/^\s*(?:[-+*]|\d+[.)])\s+/, "");
        if (fence) { if (isMarkdownFenceClose(content, fence)) fence = null; return line; }
        var opening = parseMarkdownFenceStart(content);
        if (opening) { fence = opening.marker; return line; }
        var definition = parseMarkdownReferenceDefinition(line);
        if (definition && resources[definition.href]) {
          var offset = line.indexOf(":") + 1;
          var payload = line.slice(offset);
          var destination = /^\s*(<[^>]*>|\S+)/.exec(payload);
          return destination ? line.slice(0, offset) + payload.slice(0, destination.index) + payload.slice(0, destination[0].length).replace(/\S[\s\S]*$/, resources[definition.href]) + payload.slice(destination[0].length) : line;
        }
        var result = "", cursor = 0;
        while (cursor < line.length) {
          if (line.charAt(cursor) === "`" && !isEscapedMarkdownPosition(line, cursor)) {
            var length = countMarkdownBacktickRun(line, cursor), end = findMarkdownCodeSpanEnd(line, cursor + length, length);
            if (end !== -1) { result += line.slice(cursor, end + length); cursor = end + length; continue; }
          }
          if (line.slice(cursor, cursor + 2) === "![" && !isEscapedMarkdownPosition(line, cursor)) {
            var labelEnd = findMarkdownLinkLabelEnd(line, cursor + 2);
            if (labelEnd !== -1 && line.charAt(labelEnd + 1) === "(") {
              var payloadEnd = findMarkdownLinkPayloadEnd(line, labelEnd + 2);
              if (payloadEnd !== -1) {
                var payloadText = line.slice(labelEnd + 2, payloadEnd);
                var image = parseMarkdownLinkPayload(escapeHtml(payloadText));
                if (resources[image.destination]) {
                  result += createMarkdownImage(unescapeMarkdownPunctuation(line.slice(cursor + 2, labelEnd)), resources[image.destination], image.title);
                  cursor = payloadEnd + 1; continue;
                }
              }
            }
          }
          if (line.slice(cursor, cursor + 3) === "![[" && !isEscapedMarkdownPosition(line, cursor)) {
            var wikiEnd = line.indexOf("]]", cursor + 3);
            var wiki = wikiEnd === -1 ? [] : line.slice(cursor + 3, wikiEnd).split("|");
            if (resources[wiki[0]]) { result += createMarkdownImage(wiki[1] || wiki[0], resources[wiki[0]]); cursor = wikiEnd + 2; continue; }
          }
          result += line.charAt(cursor++);
        }
        return result;
      }).join(newline);
      var verified = document.createElement("div");
      verified.innerHTML = parseMarkdown(output).html;
      var unresolved = Array.prototype.some.call(verified.querySelectorAll("img"), function (image) {
        var source = documentImageSource(image);
        return isLocalDocumentImage(source) && (!keepUnresolved || missing.indexOf(source) === -1);
      });
      var originalCode = Array.prototype.map.call(container.querySelectorAll("pre,code"), function (node) { return node.textContent; });
      var exportedCode = Array.prototype.map.call(verified.querySelectorAll("pre,code"), function (node) { return node.textContent; });
      if (unresolved || JSON.stringify(originalCode) !== JSON.stringify(exportedCode))
        throw new Error("This local image syntax cannot be copied safely. Replace it with a Markdown image or embed it before Save As.");
      return output;
    });
  }

  function applyImageSrcRules(src) {
    var value = String(src || "");
    if (!value) return value;
    var settings = state.settings || {};
    var isNetwork = /^https?:\/\//i.test(value);
    if (isNetwork && settings.imgNetwork === false) return value;
    if (!isNetwork && settings.imgLocal === false) return value;
    if (settings.imgEscape) {
      value = value.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29");
    }
    if (settings.imgDotSlash && settings.imageRefs && !isNetwork &&
      !/^(?:\.\/|\.\.\/|[A-Za-z]:[\\/]|data:|file:)/i.test(value) && value.charAt(0) !== "/") {
      value = "./" + value;
    }
    return value;
  }

  function normalizeSerializedMarkdown(value) {
    var output = [], fence = null;
    String(value).split("\n").forEach(function (line) {
      var content = line.replace(/^(?: {0,3}>[ \t]?)+/, "");
      if (fence) {
        output.push(line);
        if (isMarkdownFenceClose(content, fence)) fence = null;
        return;
      }
      var opening = parseMarkdownFenceStart(content);
      if (opening) { fence = opening.marker; output.push(line); return; }
      if (!line.trim() || !/^(?: {4}|\t)/.test(line)) line = line.replace(/[ \t]+$/, "");
      if (line || output.length && output[output.length - 1] !== "") output.push(line);
    });
    while (output.length && output[output.length - 1] === "") output.pop();
    return output.join("\n");
  }

  function htmlToMarkdown(html) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    function cleanText(value) {
      return String(value || "").replace(/\u00a0/g, " ").replace(/[ \t]+\n/g, "\n").trim();
    }
    function tableCellText(node) {
      return escapeMarkdownTableCell(cleanMarkdownTableCellText(Array.prototype.map.call(node.childNodes, tableCellChildMarkdown).join("")));
    }
    function tableCellChildMarkdown(node) {
      if (node && node.nodeType === Node.ELEMENT_NODE && node.tagName && node.tagName.toLowerCase() === "br") return node.hasAttribute("data-editor-linebox") ? "" : "<br>";
      return walk(node);
    }
    function cleanMarkdownTableCellText(value) {
      var text = String(value || "")
        .replace(/\u00a0/g, " ")
        .replace(/[ \t]*\n+[ \t]*/g, "<br>")
        .replace(/[ \t]+/g, " ")
        .replace(/\s*<br>\s*/gi, "<br>")
        .trim();
      return /^(?:<br>)*$/i.test(text) ? "" : text;
    }
    function renderChildren(node) {
      return Array.prototype.map.call(node.childNodes, walk).join("");
    }
    function renderListMarkdown(node) {
      return Array.prototype.map.call(node.children || [], function (child) {
        return child.tagName && child.tagName.toLowerCase() === "li" ? renderListItemMarkdown(child) : "";
      }).join("");
    }
    function renderListItemInlineMarkdown(node) {
      return cleanText(Array.prototype.map.call(node.childNodes || [], function (child) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          var childTag = child.tagName.toLowerCase();
          if (childTag === "ul" || childTag === "ol" || childTag === "button") return "";
          if (childTag === "input" && (child.getAttribute("type") || "").toLowerCase() === "checkbox") return "";
          if (child.getAttribute("data-md-list-continuation") === "true") return "";
        }
        return walk(child);
      }).join("").replace(/\n+/g, " "));
    }
    function renderListContinuationMarkdown(node, fallbackIndent) {
      var indent = Math.max(Number(fallbackIndent) || 1, Number(node.getAttribute("data-md-indent")) || 0);
      var prefix = "  ".repeat(indent);
      var text = Array.prototype.map.call(node.childNodes || [], walk).join("").replace(/^\n+|\n+$/g, "");
      if (!text) return "";
      return text.split("\n").map(function (line) {
        return prefix + line;
      }).join("\n") + "\n";
    }
    function renderListItemMarkdown(node) {
      var checkbox = getDirectTaskCheckbox(node);
      var indent = Math.max(0, Number(node.getAttribute("data-md-indent")) || 0);
      var prefix = "  ".repeat(indent);
      var marker = normalizeListMarker(node.getAttribute("data-md-marker") || "");
      if (!marker) marker = node.parentElement && node.parentElement.tagName.toLowerCase() === "ol" ? "1." : "-";
      var text = renderListItemInlineMarkdown(node);
      var line;
      if (checkbox) {
        var taskMarker = /^\d+[.)]$/.test(marker) ? marker : "-";
        var originalTaskMarker = checkbox.getAttribute("data-md-task-marker") || " ";
        var checkedMarker = originalTaskMarker !== " " ? originalTaskMarker : "x";
        line = prefix + taskMarker + " [" + (checkbox.checked ? checkedMarker : " ") + "]" + (text ? " " + text : "") + "\n";
      } else {
        line = prefix + marker + (text ? " " + text : "") + "\n";
      }
      var nested = Array.prototype.map.call(node.children || [], function (child) {
        var childTag = child.tagName && child.tagName.toLowerCase();
        if (childTag === "ul" || childTag === "ol") return renderListMarkdown(child);
        return child.getAttribute("data-md-list-continuation") === "true"
          ? renderListContinuationMarkdown(child, indent + 1)
          : "";
      }).join("");
      return line + nested;
    }
    function walk(node) {
      if (node && node.nodeType === Node.ELEMENT_NODE && node.classList && node.classList.contains("eq-no")) return "";
      if (node && node.nodeType === Node.ELEMENT_NODE && node.classList && node.classList.contains("md-raw-inline")) {
        // the math preview tooltip lives inside the raw span but must not leak
        // into the serialized markdown
        if (!node.querySelector || !node.querySelector(".md-math-tooltip")) return node.textContent || "";
        var rawSpanText = "";
        for (var ri = 0; ri < node.childNodes.length; ri += 1) {
          var rc = node.childNodes[ri];
          if (rc.nodeType === Node.ELEMENT_NODE && rc.classList && rc.classList.contains("md-math-tooltip")) continue;
          rawSpanText += rc.nodeType === Node.TEXT_NODE ? (rc.nodeValue || "") : (rc.textContent || "");
        }
        return rawSpanText;
      }
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || "";
      if (node.nodeType !== Node.ELEMENT_NODE) return "";
      var tag = node.tagName.toLowerCase();
      var className = node.className || "";
      if (node.classList && node.classList.contains("md-table-scroll")) return renderChildren(node);

      // KaTeX / MathJax round-trip: the MathML annotation carries the original
      // LaTeX source, so pasted formulas come back as $...$ instead of soup.
      if (/^katex-mathml$/.test(className)) {
        var annotation = node.querySelector ? node.querySelector("annotation[encoding='application/x-tex']") : null;
        var latex = cleanText(annotation ? annotation.textContent : "");
        if (!latex) latex = cleanText(node.getAttribute("data-tex") || "");
        return latex ? "$" + latex + "$" : "";
      }
      if (/katex-html/.test(className)) return "";
      if (/katex-display/.test(className)) {
        var displayAnnotation = node.querySelector ? node.querySelector("annotation[encoding='application/x-tex']") : null;
        var displayTex = cleanText(displayAnnotation ? displayAnnotation.textContent : node.getAttribute("data-tex") || "");
        if (displayTex) return "\n$$\n" + displayTex + "\n$$\n\n";
        return cleanText(node.textContent) + "\n\n";
      }
      if (/mathjax|MathJax/i.test(className) && node.querySelector && node.querySelector("annotation[encoding='application/x-tex']")) {
        var jaxAnnotation = node.querySelector("annotation[encoding='application/x-tex']");
        return "$" + cleanText(jaxAnnotation.textContent) + "$";
      }
      if (tag === "math" && node.getAttribute("encoding") === "application/x-tex") {
        return cleanText(node.textContent);
      }
      if (/trailing-paragraph/.test(className) && !cleanText(node.textContent)) return "";
      if (node.hasAttribute("data-md-escaped-punctuation")) {
        return "\\" + (node.getAttribute("data-md-escaped-punctuation") || "");
      }
      if (node.hasAttribute("data-md-html-entity")) {
        return decodeDataAttr(node.getAttribute("data-md-html-entity") || "");
      }

      if (/md-comment/.test(className)) {
        var comment = decodeDataAttr(node.getAttribute("data-md-comment") || "");
        return comment ? comment + "\n\n" : "";
      }

      if (/md-html-block/.test(className)) {
        var rawHtml = decodeDataAttr(node.getAttribute("data-md-raw-html") || "");
        return rawHtml ? rawHtml + "\n\n" : cleanText(node.textContent) + "\n\n";
      }

      if (/md-frontmatter/.test(className)) {
        var rows = Array.prototype.map.call(node.querySelectorAll(".frontmatter-row"), function (row) {
          var key = row.querySelector(".frontmatter-key");
          var value = key ? key.nextElementSibling : null;
          return cleanText(key && key.textContent) + ": " + cleanText(value && value.textContent);
        }).filter(function (line) { return line.replace(/:\s*$/, "").trim(); });
        var raw = decodeDataAttr(node.getAttribute("data-md-raw") || "");
        var fence = node.getAttribute("data-md-fence") || "---";
        var signature = decodeDataAttr(node.getAttribute("data-md-signature") || "");
        if (raw && signature === normalizeDefinitionBody(raw)) return fence + "\n" + raw + "\n" + fence + "\n\n";
        if (raw && signature === rows.join("\n")) return fence + "\n" + raw + "\n" + fence + "\n\n";
        return fence + "\n" + rows.join("\n") + "\n" + fence + "\n\n";
      }

      if (/md-callout/.test(className)) {
        var kind = normalizeCalloutKind(node.getAttribute("data-md-callout-kind") || "NOTE");
        var fallbackFold = node.classList.contains("is-foldable") ? (node.classList.contains("is-collapsed") ? "-" : "+") : "";
        var fold = normalizeCalloutFold(node.getAttribute("data-md-callout-fold") || fallbackFold || cleanText(node.querySelector(".callout-fold") && node.querySelector(".callout-fold").textContent));
        var fallbackTitle = node.querySelector(".callout-title-text") || node.querySelector(".callout-title");
        var title = normalizeCalloutTitle(node.getAttribute("data-md-callout-title") || cleanText(fallbackTitle && fallbackTitle.textContent), kind);
        var body = getCalloutBodyMarkdown(node, walk).split("\n");
        return "> [!" + kind + "]" + fold + (title && title !== kind ? " " + title : "") + "\n" + body.map(function (line) {
          return line ? "> " + line : ">";
        }).join("\n") + "\n\n";
      }

      if (/md-diagram/.test(className)) {
        var diagramTitle = node.querySelector(".diagram-title");
        var diagramCode = node.querySelector("pre");
        var diagramInfo = node.hasAttribute("data-md-diagram-info-source")
          ? decodeDataAttr(node.getAttribute("data-md-diagram-info-source") || "")
          : decodeDataAttr(node.getAttribute("data-md-diagram-info") || "") || cleanText(diagramTitle && diagramTitle.textContent);
        var diagramFence = decodeDataAttr(node.getAttribute("data-md-diagram-fence") || "");
        return renderFencedCodeBlockMarkdown(diagramInfo, cleanText(diagramCode && diagramCode.textContent), diagramFence) + "\n\n";
      }

      if (/md-math/.test(className)) {
        var mathCode = node.querySelector("pre");
        var mathTex = cleanText(mathCode && mathCode.textContent);
        if (node.getAttribute("data-md-math-syntax") === "bracket") {
          if (node.getAttribute("data-md-math-open") === "single") return "\n\\[" + mathTex + "\\]\n\n";
          return "\n\\[\n" + mathTex + "\n\\]\n\n";
        }
        return "$$\n" + mathTex + "\n$$\n\n";
      }

      if (/md-footnotes/.test(className)) {
        return Array.prototype.map.call(node.querySelectorAll("li[data-md-footnote-id]"), function (item) {
          if (item.hasAttribute("data-md-inline-footnote-definition")) return "";
          var id = item.getAttribute("data-md-footnote-id") || (item.id || "").replace(/^fn-/, "") || "note";
          var text = getRenderedFootnoteBodyMarkdown(item, walk);
          var raw = decodeDataAttr(item.getAttribute("data-md-raw") || "");
          var signature = decodeDataAttr(item.getAttribute("data-md-signature") || "");
          if (raw && signature === normalizeDefinitionBody(text)) return raw;
          return formatFootnoteDefinition(id, text);
        }).join("\n") + "\n";
      }

      if (/md-list-block/.test(className)) {
        return "\n" + Array.prototype.map.call(node.children || [], function (child) {
          var childTag = child.tagName && child.tagName.toLowerCase();
          if (childTag === "ul" || childTag === "ol") return renderListMarkdown(child);
          return walk(child).replace(/^\n+|\n+$/g, "");
        }).join("").replace(/\n{3,}/g, "\n\n").trim() + "\n\n";
      }

      var content = renderChildren(node);
      if (node.getAttribute("data-md-html-inline")) {
        var htmlTag = String(node.getAttribute("data-md-html-inline") || tag).toLowerCase();
        if (!isSafeInlineHtmlTag(htmlTag)) return content;
        if (htmlTag === "br") return "<br>";
        return "<" + htmlTag + ">" + content + "</" + htmlTag + ">";
      }
      if (tag === "sup" && node.hasAttribute("data-md-inline-footnote")) {
        return "^[" + decodeDataAttr(node.getAttribute("data-md-inline-footnote")) + "]";
      }
      if (tag === "sup" && node.getAttribute("data-md-footnote-ref")) {
        return "[^" + normalizeMarkdownLabel(node.getAttribute("data-md-footnote-ref")) + "]";
      }
      if (/\bwiki-embed\b/.test(className)) {
        var embedTarget = normalizeMarkdownWikiPart(node.getAttribute("data-md-wiki-target") || cleanText(content));
        var embedAlias = normalizeMarkdownWikiPart(node.getAttribute("data-md-wiki-alias") || "");
        if (!embedTarget) embedTarget = normalizeMarkdownWikiPart(cleanText(content)) || "Embed";
        return formatMarkdownWikiSyntax(embedTarget, embedAlias, true);
      }
      if (/\bwiki-link\b/.test(className)) {
        var wikiTarget = normalizeMarkdownWikiPart(node.getAttribute("data-md-wiki-target") || cleanText(content));
        var wikiAlias = normalizeMarkdownWikiPart(node.getAttribute("data-md-wiki-alias") || "");
        if (!wikiTarget) wikiTarget = normalizeMarkdownWikiPart(cleanText(content)) || "Page";
        return formatMarkdownWikiSyntax(wikiTarget, wikiAlias, false);
      }
      if (/^h[1-6]$/.test(tag)) {
        var headingLevel = Number(tag[1]);
        var headingText = cleanText(content);
        if (node.getAttribute("data-md-heading-style") === "setext" && headingLevel <= 2) {
          return "\n" + headingText + "\n" + renderSetextHeadingUnderline(headingText, headingLevel) + "\n\n";
        }
        var headingMarker = "#".repeat(headingLevel);
        if (node.getAttribute("data-md-heading-closing") === "true") {
          return "\n" + headingMarker + (headingText ? " " + headingText + " " : " ") + headingMarker + "\n\n";
        }
        return "\n" + headingMarker + (headingText ? " " + headingText : "") + "\n\n";
      }
      if (tag === "strong" || tag === "b") {
        var strongMarker = node.getAttribute("data-md-strong-marker") || "**";
        if (strongMarker !== "__") strongMarker = "**";
        return strongMarker + content + strongMarker;
      }
      if (tag === "em" || tag === "i") {
        var emMarker = node.getAttribute("data-md-em-marker") || "_";
        if (emMarker !== "*") emMarker = "_";
        return emMarker + content + emMarker;
      }
      if (tag === "del" || tag === "s") return "~~" + content + "~~";
      if (tag === "mark" && /\bsearch-hit\b/.test(className)) return content;
      if (tag === "mark") return "==" + content + "==";
      if (tag === "sup" && state.settings && state.settings.syntaxSuperscript) return "^" + content + "^";
      if (tag === "sub" && state.settings && state.settings.syntaxSubscript) return "~" + content + "~";
      if (tag === "u") return "<u>" + content + "</u>";
      if (tag === "code" && node.closest("pre")) return cleanText(node.textContent);
      if (tag === "code" && /\binline-math\b/.test(className)) {
        var inlineMath = cleanText(node.getAttribute("data-md-inline-math") || content || node.textContent);
        var inlineSyntax = node.getAttribute("data-md-inline-syntax");
        if (inlineSyntax === "paren") return "\\(" + normalizeInlineMathSource(inlineMath) + "\\)";
        if (inlineSyntax === "bracket") return "\\[" + normalizeInlineMathSource(inlineMath) + "\\]";
        return "$" + normalizeInlineMathSource(inlineMath) + "$";
      }
      if (tag === "code") {
        var codeText = String(node.textContent || "").replace(/\u00a0/g, " ");
        var originalCode = decodeDataAttr(node.getAttribute("data-md-code-raw") || "");
        var originalCodeText = decodeDataAttr(node.getAttribute("data-md-code-text") || "");
        var originalFence = Number(node.getAttribute("data-md-code-fence") || 0);
        if (node.getAttribute("data-md-code-span") === "true" && originalCode && codeText === originalCodeText) {
          return "`".repeat(Math.max(1, originalFence)) + originalCode + "`".repeat(Math.max(1, originalFence));
        }
        return formatMarkdownCodeSpan(codeText);
      }
      if (tag === "kbd") return "<kbd>" + normalizeKbdText(content || node.textContent) + "</kbd>";
      if (tag === "a") {
        var refId = node.getAttribute("data-md-reference-id") || "";
        var refHref = node.getAttribute("data-md-reference-href") || "";
        var refTitle = node.getAttribute("data-md-reference-title") || "";
        var href = node.getAttribute("href") || "";
        if (refId && href === refHref && (node.getAttribute("title") || "") === refTitle) {
          var refStyle = node.getAttribute("data-md-reference-style") || "full";
          var contentLabel = normalizeMarkdownReferenceKey(content);
          var refKey = normalizeMarkdownReferenceKey(refId);
          if (contentLabel === refKey && refStyle === "collapsed") return "[" + content + "][]";
          if (contentLabel === refKey && refStyle === "shortcut") return "[" + content + "]";
          return "[" + content + "][" + normalizeMarkdownLabel(refId) + "]";
        }
        if (node.getAttribute("data-md-autolink-style") === "angle") {
          var angleRaw = decodeDataAttr(node.getAttribute("data-md-autolink-raw") || "");
          if (isAngleAutolinkEquivalent(content, href, angleRaw)) return "<" + angleRaw + ">";
        }
        if (node.getAttribute("data-md-autolink-style") === "www") {
          var wwwRaw = decodeDataAttr(node.getAttribute("data-md-autolink-raw") || "");
          if (isWwwAutolinkEquivalent(content, href, wwwRaw)) return wwwRaw;
        }
        if (node.getAttribute("data-md-autolink-style") === "email") {
          var emailRaw = decodeDataAttr(node.getAttribute("data-md-autolink-raw") || "");
          if (isEmailAutolinkEquivalent(content, href, emailRaw)) return emailRaw;
        }
        if (node.getAttribute("data-md-autolink") === "true" && isAutolinkEquivalent(content, href)) {
          return normalizeAutolinkText(href);
        }
        return createMarkdownLink(content, href, node.getAttribute("title") || "");
      }
      if (tag === "img") {
        var imageAlt = node.getAttribute("alt") || "image";
        var imageSrc = documentImageSource(node);
        var imageTitle = node.getAttribute("title") || "";
        var imageRefId = node.getAttribute("data-md-reference-id") || "";
        var imageRefHref = node.getAttribute("data-md-reference-href") || "";
        var imageRefTitle = node.getAttribute("data-md-reference-title") || "";
        if (node.getAttribute("data-md-reference-kind") === "image" && imageRefId && imageSrc === imageRefHref && imageTitle === imageRefTitle) {
          var imageRefStyle = node.getAttribute("data-md-reference-style") || "full";
          var altKey = normalizeMarkdownReferenceKey(imageAlt);
          var imageRefKey = normalizeMarkdownReferenceKey(imageRefId);
          if (altKey === imageRefKey && imageRefStyle === "collapsed") return "![" + normalizeMarkdownInlineText(imageAlt) + "][]";
          if (altKey === imageRefKey && imageRefStyle === "shortcut") return "![" + normalizeMarkdownInlineText(imageAlt) + "]";
          return "![" + normalizeMarkdownInlineText(imageAlt) + "][" + normalizeMarkdownLabel(imageRefId) + "]";
        }
        return createMarkdownImage(imageAlt, applyImageSrcRules(imageSrc), imageTitle);
      }
      if (tag === "pre") {
        if (node.getAttribute("data-md-code-style") === "indented") {
          return "\n" + renderIndentedCodeBlockMarkdown(collectVisualCode(node)) + "\n\n";
        }
        var info = node.hasAttribute("data-md-code-info-source")
          ? decodeDataAttr(node.getAttribute("data-md-code-info-source") || "")
          : decodeDataAttr(node.getAttribute("data-md-code-info") || "") || node.getAttribute("data-lang") || "text";
        var fenceMarker = decodeDataAttr(node.getAttribute("data-md-code-fence") || "");
        return "\n" + renderFencedCodeBlockMarkdown(info, collectVisualCode(node), fenceMarker) + "\n\n";
      }
      if (tag === "blockquote") {
        var quoteLines = cleanText(content).split("\n");
        while (quoteLines.length && !quoteLines[0].trim()) quoteLines.shift();
        while (quoteLines.length && !quoteLines[quoteLines.length - 1].trim()) quoteLines.pop();
        quoteLines = quoteLines.reduce(function (accumulator, line) {
          if (!line.trim()) {
            var previous = accumulator[accumulator.length - 1];
            if (!previous || previous === ">") return accumulator;
            accumulator.push(">");
            return accumulator;
          }
          accumulator.push("> " + line.replace(/[ \t]+$/, ""));
          return accumulator;
        }, []);
        return "\n" + quoteLines.join("\n") + "\n\n";
      }
      if (tag === "ul" || tag === "ol") return "\n" + renderListMarkdown(node) + "\n";
      if (tag === "li") {
        return renderListItemMarkdown(node);
      }
      if (tag === "table") {
        var headerCells = Array.prototype.slice.call(node.querySelectorAll("thead th"));
        var headers = headerCells.map(tableCellText);
        var bodyRows = Array.prototype.map.call(node.querySelectorAll("tbody tr"), function (row) {
          return Array.prototype.map.call(row.querySelectorAll("td"), tableCellText);
        });
        if (!headers.length && bodyRows.length) {
          headers = bodyRows.shift();
          headerCells = [];
        }
        var divider = headers.map(function (_, index) {
          return getTableAlignMarker(headerCells[index] ? getTableCellAlign(headerCells[index]) : getTableBodyColumnAlign(node, index));
        });
        return "\n| " + headers.join(" | ") + " |\n| " + divider.join(" | ") + " |\n" + bodyRows.map(function (row) {
          return "| " + headers.map(function (_, index) { return row[index] || ""; }).join(" | ") + " |";
        }).join("\n") + "\n\n";
      }
      if (tag === "hr") {
        var rule = decodeDataAttr(node.getAttribute("data-md-rule") || "");
        return "\n" + (parseMarkdownThematicBreak(rule) ? rule : "---") + "\n\n";
      }
      if (tag === "p" || tag === "div" || tag === "section") return "\n" + cleanText(content) + "\n\n";
      if (tag === "br" && node.hasAttribute("data-editor-linebox")) return "";
      if (tag === "br" && node.hasAttribute("data-md-hard-break")) return "\\\n";
      if (tag === "br") return "\n";
      return content;
    }
    return normalizeSerializedMarkdown(Array.prototype.map.call(doc.body.childNodes, walk).join(""));
  }

  function insertAtCursor(text) {
    var start = input.selectionStart;
    setInputValue(input.value.slice(0, start) + text + input.value.slice(input.selectionEnd), start, start + text.length);
  }

  function focusSearch() {
    nativeInspectorView = "delegated";
    setSidePanelOpen("inspector", true);
    updateSearch(false);
    if (nativeShell.workspaceEnabled) callNativeBridge("focusNativeInspectorDetail", { field: "search" }).catch(function () {});
    else focusFieldAfterPanelReveal(searchInput);
  }

  function focusReplace() {
    nativeInspectorView = "delegated";
    setSidePanelOpen("inspector", true);
    updateSearch(false);
    if (nativeShell.workspaceEnabled) callNativeBridge("focusNativeInspectorDetail", { field: "replace" }).catch(function () {});
    else focusFieldAfterPanelReveal(replaceInput);
  }

  function focusFieldAfterPanelReveal(field) {
    setTimeout(function () {
      var focusField = function () {
        field.focus();
        field.select();
      };
      if (typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(focusField);
      } else {
        focusField();
      }
    }, 0);
  }

  function handleSearchKeydown(event) {
    if (event.defaultPrevented) return;
    if (event.key === "Enter") {
      event.preventDefault();
      jumpMatch(event.shiftKey ? -1 : 1);
    }
  }

  function handleReplaceKeydown(event) {
    if (event.defaultPrevented) return;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      replaceAllMatches();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      replaceActiveMatch();
    }
  }

  function updateSearch(allowJump) {
    var query = searchInput.value;
    var pattern = createSearchPattern(query);
    state.matches = findSearchMatches(input.value, query, pattern);
    state.matchIndex = -1;
    var isZh = getUiLanguage() === "zh-CN";
    matchStatus.textContent = pattern.error ? pattern.error : state.matches.length + (isZh ? " 个匹配" : " matches");
    highlightPreview(pattern);
    if (allowJump !== false && state.matches.length) jumpMatch(1);
  }

  function getSearchOptions() {
    return {
      caseSensitive: Boolean(searchCaseToggle && searchCaseToggle.checked),
      wholeWord: Boolean(searchWholeWordToggle && searchWholeWordToggle.checked),
      regex: Boolean(searchRegexToggle && searchRegexToggle.checked),
    };
  }

  function createSearchPattern(query, options) {
    var searchOptions = options || getSearchOptions();
    if (!query || !searchOptions.regex) return { options: searchOptions };
    try {
      return {
        options: searchOptions,
        regex: new RegExp(query, "g" + (searchOptions.caseSensitive ? "" : "i") + "m"),
        singleRegex: new RegExp(query, (searchOptions.caseSensitive ? "" : "i") + "m"),
      };
    } catch (error) {
      return { options: searchOptions, error: saveStatusText("invalidRegex") };
    }
  }

  function findSearchMatches(value, query, pattern) {
    var matches = [];
    if (!query) return matches;
    var searchPattern = pattern || createSearchPattern(query);
    var options = searchPattern.options || getSearchOptions();
    if (searchPattern.error) return matches;
    if (options.regex) return findRegexSearchMatches(value, searchPattern.regex, options);
    var haystack = options.caseSensitive ? value : value.toLowerCase();
    var needle = options.caseSensitive ? query : query.toLowerCase();
    var pos = haystack.indexOf(needle);
    while (pos !== -1) {
      var end = pos + needle.length;
      if (!options.wholeWord || isWholeWordMatch(value, pos, end)) {
        matches.push({ start: pos, end: end });
      }
      pos = haystack.indexOf(needle, pos + Math.max(1, needle.length));
    }
    return matches;
  }

  function findRegexSearchMatches(value, regex, options) {
    var matches = [];
    if (!regex) return matches;
    regex.lastIndex = 0;
    var match;
    while ((match = regex.exec(value)) !== null) {
      var text = match[0] || "";
      var start = match.index;
      var end = start + text.length;
      if (text && (!options.wholeWord || isWholeWordMatch(value, start, end))) {
        matches.push({ start: start, end: end });
      }
      if (!text) regex.lastIndex = match.index + 1;
    }
    return matches;
  }

  function getSearchReplacementText(matchText, replacement) {
    var pattern = createSearchPattern(searchInput.value);
    if (!pattern.options.regex || pattern.error || !pattern.singleRegex) return replacement;
    return String(matchText || "").replace(pattern.singleRegex, replacement);
  }

  function isWholeWordMatch(value, start, end) {
    return !isSearchWordChar(value.charAt(start - 1)) && !isSearchWordChar(value.charAt(end));
  }

  function isSearchWordChar(char) {
    return /[A-Za-z0-9_]/.test(char || "");
  }

  function jumpMatch(direction) {
    if (!state.matches.length) return;
    state.matchIndex = (state.matchIndex + direction + state.matches.length) % state.matches.length;
    var match = state.matches[state.matchIndex];
    input.focus();
    input.setSelectionRange(match.start, match.end);
    var isZh = getUiLanguage() === "zh-CN";
    matchStatus.textContent = (state.matchIndex + 1) + " / " + state.matches.length + (isZh ? " 个匹配" : " matches");
  }

  function replaceActiveMatch() {
    if (state.matchIndex < 0) jumpMatch(1);
    var match = state.matches[state.matchIndex];
    if (!match) return;
    var replacement = replaceInput.value;
    var replacementText = getSearchReplacementText(input.value.slice(match.start, match.end), replacement);
    setInputValue(input.value.slice(0, match.start) + replacementText + input.value.slice(match.end), match.start, match.start + replacementText.length);
    updateSearch();
  }

  function replaceAllMatches() {
    var query = searchInput.value;
    if (!query) return;
    var matches = findSearchMatches(input.value, query);
    if (!matches.length) return;
    var replacement = replaceInput.value;
    var value = input.value;
    for (var i = matches.length - 1; i >= 0; i -= 1) {
      var matchReplacement = getSearchReplacementText(value.slice(matches[i].start, matches[i].end), replacement);
      value = value.slice(0, matches[i].start) + matchReplacement + value.slice(matches[i].end);
    }
    var cursor = Math.min(input.selectionStart, value.length);
    setInputValue(value, cursor, cursor);
    updateSearch(false);
  }

  function highlightPreview(pattern) {
    var query = searchInput.value;
    clearSearchHighlights();
    var searchPattern = pattern || createSearchPattern(query);
    if (!query || searchPattern.error) return;
    var walker = document.createTreeWalker(preview, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (node.parentElement && node.parentElement.closest("script, style")) return NodeFilter.FILTER_REJECT;
        return findSearchMatches(node.nodeValue, query, searchPattern).length ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (node) {
      var value = node.nodeValue;
      var matches = findSearchMatches(value, query, searchPattern);
      var frag = document.createDocumentFragment();
      var pos = 0;
      matches.forEach(function (match) {
        frag.appendChild(document.createTextNode(value.slice(pos, match.start)));
        var mark = document.createElement("mark");
        mark.className = "search-hit";
        mark.textContent = value.slice(match.start, match.end);
        frag.appendChild(mark);
        pos = match.end;
      });
      frag.appendChild(document.createTextNode(value.slice(pos)));
      node.parentNode.replaceChild(frag, node);
    });
  }

  function clearSearchHighlights() {
    Array.prototype.slice.call(preview.querySelectorAll("mark.search-hit")).forEach(function (mark) {
      var parent = mark.parentNode;
      if (!parent) return;
      while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
      parent.removeChild(mark);
      parent.normalize();
    });
  }

  function syncPreviewScroll() {
    if (state.syncLock || state.mode !== "source") return;
    state.syncLock = true;
    var ratio = input.scrollTop / Math.max(1, input.scrollHeight - input.clientHeight);
    preview.parentElement.scrollTop = ratio * Math.max(1, preview.parentElement.scrollHeight - preview.parentElement.clientHeight);
    window.setTimeout(function () { state.syncLock = false; }, 30);
  }

  function syncSourceScroll() {
    if (state.syncLock || state.mode !== "source") return;
    state.syncLock = true;
    var pane = preview.parentElement;
    var ratio = pane.scrollTop / Math.max(1, pane.scrollHeight - pane.clientHeight);
    input.scrollTop = ratio * Math.max(1, input.scrollHeight - input.clientHeight);
    window.setTimeout(function () { state.syncLock = false; }, 30);
  }

  function setMode(mode) {
    closeMenuBarMenus();
    flushEditorInput();
    var wasWrite = state.mode === "write";
    if (wasWrite && mode !== "write" && state.sourceInline) {
      commitSourceInline();
    }
    if (wasWrite && mode !== "write" && state.sourceBlock) {
      transitionSourceView(null);
    }
    if (wasWrite && mode !== "write") {
      syncMarkdownFromPreview();
    }
    state.mode = mode;
    applyShellState();
    if (wasWrite && mode !== "write") {
      updateAll();
    } else {
      updateCursor();
    }
    scheduleSave();
  }

  function setPanel(panel) {
    outlineTab = panel;
    state.activeSidePanel = "outline";
    applySidePanelVisibility();
    document.querySelectorAll("[data-panel]").forEach(function (button) {
      button.classList.toggle("active", button.getAttribute("data-panel") === panel);
    });
    outlinePanel.classList.toggle("hidden", panel !== "outline");
    blocksPanel.classList.toggle("hidden", panel !== "blocks");
  }

  function setTheme(theme) {
    if (THEME_IDS.indexOf(theme) === -1) return;
    if (state.theme === theme) return;
    state.theme = theme;
    applyShellState();
    updateSettingsControls();
    invalidateDiagramRenders();
    renderDiagramsInPreview();
    scheduleSave();
  }

  function invalidateDiagramRenders() {
    preview.querySelectorAll("[data-mermaid-src]").forEach(function (node) {
      node.removeAttribute("data-mermaid-src");
    });
  }

  function toggleFullScreen() {
    if (hasNativeBridge()) {
      callNativeBridge("toggleFullScreen").catch(function () { /* host may refuse */ });
      return;
    }
    if (document.fullscreenElement) {
      document.exitFullscreen();
      return;
    }
    document.documentElement.requestFullscreen();
  }

  function toggleTheme() {
    var darkNow = effectiveTheme() === "night";
    if (darkNow && state.osDark && state.settings && state.settings.darkThemeToggle) {
      state.settings.darkThemeToggle = false;
      state.theme = "github";
    } else if (!darkNow && state.osDark && state.settings && state.settings.darkThemeToggle) {
      state.theme = (state.settings && state.settings.darkTheme) || "night";
    } else {
      state.theme = darkNow ? "github" : "night";
    }
    applyShellState();
    updateSettingsControls();
    invalidateDiagramRenders();
    renderDiagramsInPreview();
    scheduleSave();
  }

  function setUiStyle(style) {
    state.uiStyle = style === "obsidian" ? "obsidian" : "typora";
    applyShellState();
    updateSettingsControls();
    scheduleSave();
  }

  function toggleUiStyle() {
    setUiStyle(state.uiStyle === "obsidian" ? "typora" : "obsidian");
  }

  function toggleTypewriter() {
    updateSetting("typewriter", !(state.settings && state.settings.typewriter));
    queueTypewriterScroll();
  }

  function queueTypewriterScroll() {
    window.clearTimeout(state.typewriterTimer);
    state.typewriterTimer = window.setTimeout(applyTypewriterScroll, 40);
  }

  function applyTypewriterScroll() {
    if (!state.settings || !state.settings.typewriter) return;
    if (state.mode !== "write") return;
    var selection = window.getSelection();
    if (!selection || !selection.rangeCount || !selection.isCollapsed) return;
    var range = selection.getRangeAt(0);
    if (!preview.contains(range.startContainer)) return;
    var caretRect = range.getBoundingClientRect();
    if (!caretRect || !caretRect.height) {
      var caretBlock = range.startContainer.nodeType === Node.ELEMENT_NODE
        ? range.startContainer
        : range.startContainer.parentElement;
      while (caretBlock && preview.contains(caretBlock)) {
        var blockRect = caretBlock.getBoundingClientRect();
        if (blockRect && blockRect.height) { caretRect = blockRect; break; }
        caretBlock = caretBlock.parentElement;
      }
    }
    if (!caretRect || !caretRect.height) return;
    var pane = preview.parentElement;
    if (!pane) return;
    var paneRect = pane.getBoundingClientRect();
    var anchor = caretRect.top + caretRect.height / 2 - paneRect.top + pane.scrollTop;
    var desired = Math.max(0, anchor - paneRect.height * 0.4);
    if (Math.abs(pane.scrollTop - desired) > 1) pane.scrollTop = desired;
  }

  function toggleFocus() {
    state.focus = !state.focus;
    applyShellState();
    scheduleSave();
  }

  function exportMarkdown() {
    return persistDocument(true);
  }

  function exportHtml() {
    return preparePortableHtmlExport().then(function (html) {
    if (hasNativeBridge()) {
      return callNativeBridge("saveHtml", {
        title: docTitle.value || "document",
        html: html,
        inDocs: Boolean(state.settings && state.settings.exportDirMode === "docs"),
      }).then(function (result) {
        if (!result || result.canceled) return;
        setSaveStatus(result.complete !== true ? "htmlExportIncomplete" : "htmlExported");
        if (result.complete === true && state.settings && state.settings.exportReveal) {
          callNativeBridge("revealLastExport").catch(function () { /* host may refuse */ });
        }
      }).catch(function (error) {
        setSaveStatus("exportFailed", error.message);
      });
    }
    download(docTitle.value || "document", "html", html, "text/html");
    }).catch(function (error) { setSaveStatus("htmlExportFailed", error.message); return false; });
  }

  function exportPlainText() {
    var text = buildPlainTextExport();
    if (hasNativeBridge()) {
      callNativeBridge("savePlainText", {
        title: docTitle.value || "document",
        text: text,
        inDocs: Boolean(state.settings && state.settings.exportDirMode === "docs"),
      }).then(function (result) {
        if (!result || result.canceled) return;
        setSaveStatus(result.complete !== true ? "textExportIncomplete" : "textExported");
        if (result.complete === true && state.settings && state.settings.exportReveal) {
          callNativeBridge("revealLastExport").catch(function () { /* host may refuse */ });
        }
      }).catch(function (error) {
        setSaveStatus("exportFailed", error.message);
      });
      return;
    }
    download(docTitle.value || "document", "txt", text, "text/plain");
    setSaveStatus("textExported");
  }

  function copyMarkdown(options) {
    return copyTextToClipboard(input.value, "markdownCopied", options && options.writeText);
  }

  function copyHtml(options) {
    return preparePortableHtmlExport().then(function (html) { return copyPreparedHtml(html, options); })
      .catch(function (error) { setSaveStatus("htmlCopyFailed", error.message); return false; });
  }

  function copyPreparedHtml(html, options) {
    if (options && options.writeText) {
      return copyTextToClipboard(html, "htmlCopied", options.writeText);
    }
    if (hasNativeBridge()) {
      return callNativeBridge("copyHtml", {
        html: html,
        text: buildPlainTextExport(),
      }).then(function (result) {
        if (result && result.copied === false) return copyTextWithSelectionFallback(html, "htmlCopied");
        setSaveStatus("htmlCopied");
        return true;
      }).catch(function () {
        return copyTextWithSelectionFallback(html, "htmlCopied");
      });
    }
    return copyTextToClipboard(html, "htmlCopied");
  }

  function copyPlainText(options) {
    return copyTextToClipboard(buildPlainTextExport(), "textCopied", options && options.writeText);
  }

  function shareDocument(options) {
    if (state.mode === "write") syncMarkdownFromPreview();
    var title = docTitle.value || "document";
    var markdown = input.value;
    var plainText = buildPlainTextExport();
    return Promise.all([preparePortableMarkdown(markdown), preparePortableHtmlExport()]).then(function (prepared) {
    markdown = prepared[0];
    var html = prepared[1];
    if (hasNativeBridge()) {
      return callNativeBridge("shareDocument", {
        title: title,
        markdown: markdown,
        text: plainText,
        html: html,
      }).then(function (result) {
        if (result && result.shared === false) {
          setSaveStatus("shareUnavailable", result.error);
          return false;
        }
        setSaveStatus("shareOpened");
        return true;
      }).catch(function (error) {
        setSaveStatus("shareFailed", error.message);
        return false;
      });
    }
    var shareApi = options && options.share ? options.share : navigator.share;
    if (typeof shareApi === "function") {
      return Promise.resolve(shareApi.call(navigator, {
        title: title,
        text: markdown || plainText,
      })).then(function () {
        setSaveStatus("shareOpened");
        return true;
      }).catch(function () {
        setSaveStatus("shareCanceled");
        return false;
      });
    }
    return copyTextToClipboard(markdown, "shareUnavailableMarkdownCopied");
    }).catch(function (error) { setSaveStatus("shareFailed", error.message); return false; });
  }

  function buildMarkdownToc() {
    flushSourceRefresh();
    var parse = state.lastParse || parseMarkdown(input.value);
    var outline = ((parse && parse.outline) || []).filter(function (item) {
      return !/^table of contents$/i.test(String(item.text || "").trim());
    });
    if (!outline.length) return "";
    var minLevel = outline.reduce(function (level, item) {
      return Math.min(level, item.level || 1);
    }, 6);
    return "## Table of contents\n\n" + outline.map(function (item) {
      var indent = "  ".repeat(Math.max(0, (item.level || minLevel) - minLevel));
      var label = normalizeMarkdownInlineText(item.text || "Section") || "Section";
      var slug = item.slug || slugify(label);
      return indent + "- [" + label + "](#" + slug + ")";
    }).join("\n");
  }

  function insertMarkdownToc() {
    if (state.mode === "write") syncMarkdownFromPreview();
    var toc = buildMarkdownToc();
    if (!toc) {
      setSaveStatus("noHeadings");
      return false;
    }
    insertBlock(toc);
    setSaveStatus("tocInserted");
    return true;
  }

  function copyMarkdownToc(options) {
    if (state.mode === "write") syncMarkdownFromPreview();
    var toc = buildMarkdownToc();
    if (!toc) {
      setSaveStatus("noHeadings");
      return Promise.resolve(false);
    }
    return copyTextToClipboard(toc, "tocCopied", options && options.writeText);
  }

  function copyTextToClipboard(text, statusKey, writeText) {
    var value = String(text || "");
    if (typeof writeText === "function") {
      return Promise.resolve(writeText(value)).then(function () {
        setSaveStatus(statusKey);
        return true;
      }).catch(function () {
        setSaveStatus("clipboardUnavailable");
        return false;
      });
    }
    if (hasNativeBridge()) {
      return callNativeBridge("copyText", {
        text: value,
      }).then(function (result) {
        if (result && result.copied === false) return copyTextWithSelectionFallback(value, statusKey);
        setSaveStatus(statusKey);
        return true;
      }).catch(function () {
        return copyTextWithSelectionFallback(value, statusKey);
      });
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(value).then(function () {
        setSaveStatus(statusKey);
        return true;
      }).catch(function () {
        return copyTextWithSelectionFallback(value, statusKey);
      });
    }
    return Promise.resolve(copyTextWithSelectionFallback(value, statusKey));
  }

  function copyTextWithSelectionFallback(text, statusKey) {
    var active = document.activeElement;
    var bookmark = active === preview || preview.contains(active) ? window.EditorCore.selection.capture(preview) : null;
    var activeSelection = null;
    if (active && typeof active.selectionStart === "number" && typeof active.selectionEnd === "number") {
      activeSelection = {
        start: active.selectionStart,
        end: active.selectionEnd,
      };
    }

    var scratch = document.createElement("textarea");
    scratch.value = text;
    scratch.setAttribute("readonly", "readonly");
    scratch.style.position = "fixed";
    scratch.style.left = "-9999px";
    scratch.style.top = "0";
    scratch.style.opacity = "0";
    // Keep the fallback selection inside the active dialog's focus boundary.
    var scratchHost = modalFrames.length ? modalFrames[modalFrames.length - 1].modal : document.body;
    scratchHost.appendChild(scratch);
    scratch.focus();
    scratch.select();

    var copied;
    try {
      copied = Boolean(document.execCommand && document.execCommand("copy"));
    } catch (error) {
      copied = false;
    }
    scratch.remove();

    if (active && typeof active.focus === "function") {
      active.focus();
      if (activeSelection && typeof active.setSelectionRange === "function") {
        active.setSelectionRange(activeSelection.start, activeSelection.end);
      }
    }

    if (bookmark) window.EditorCore.selection.restore(preview, bookmark);
    setSaveStatus(copied ? statusKey : "clipboardUnavailable");
    return copied;
  }

  function printDocument() {
    if (hasNativeBridge()) {
      return callNativeBridge("printDocument", {
        title: docTitle.value || "document",
      }).then(function (result) {
        if (result && result.started === false) {
          setSaveStatus("printUnavailable", result.error);
          return false;
        }
        setSaveStatus("printRequested");
        return true;
      }).catch(function (error) {
        setSaveStatus("printFailed", error.message);
        return false;
      });
    }
    window.print();
    setSaveStatus("printRequested");
    return Promise.resolve(true);
  }

  function revealCurrentFileLocation() {
    if (!hasNativeBridge()) {
      setSaveStatus("fileLocationRequiresUwp");
      return Promise.resolve(false);
    }
    if (!state.nativeFileBound) {
      setSaveStatus("openFileRequired");
      return Promise.resolve(false);
    }
    return callNativeBridge("revealCurrentFile").then(function (result) {
      if (result && result.launched === false) {
        setSaveStatus("fileLocationUnavailable", result.error);
        return false;
      }
      setSaveStatus("fileLocationOpened");
      return true;
    }).catch(function (error) {
      setSaveStatus("fileLocationUnavailable", error.message);
      return false;
    });
  }

  function copyCurrentFilePath() {
    if (!hasNativeBridge()) {
      setSaveStatus("filePathRequiresUwp");
      return Promise.resolve(false);
    }
    if (!state.nativeFileBound) {
      setSaveStatus("openFileRequired");
      return Promise.resolve(false);
    }
    return callNativeBridge("getCurrentFilePath", {}).then(function (result) {
      if (!result || !result.path) {
        setSaveStatus("filePathUnavailable", result && result.error);
        return false;
      }
      return copyTextToClipboard(result.path, "filePathCopied");
    }).catch(function (error) {
      setSaveStatus("filePathUnavailable", error.message);
      return false;
    });
  }

  function exportWorkspaceBackup() {
    flushEditorInput();
    var snapshot = JSON.parse(buildWorkspaceBackup());
    var name = (docTitle.value || "document") + "-document-backup";
    return preparePortableMarkdown(snapshot.document.markdown).then(function (portable) {
    snapshot.document.markdown = portable;
    var backup = JSON.stringify(snapshot, null, 2);
    if (hasNativeBridge()) {
      return callNativeBridge("saveBackup", {
        title: name,
        backup: backup,
      }).then(function (result) {
        if (!result || result.canceled) return false;
        setSaveStatus(result.complete === false ? "backupIncomplete" : "backupExported");
        return true;
      }).catch(function (error) {
        setSaveStatus("backupExportFailed", error.message);
        return false;
      });
    }
    download(name, "json", backup, "application/json");
    setSaveStatus("backupExported");
    return Promise.resolve(true);
    }).catch(function (error) { setSaveStatus("backupExportFailed", error.message); return false; });
  }

  function importWorkspaceBackup(options) {
    options = options || {};
    var perform = function () {
      if (hasNativeBridge()) {
        return callNativeBridge("openBackup").then(function (result) {
          if (!result || result.canceled) return false;
          return applyWorkspaceBackup(result.backup || result.text || "", result.fileName || "", options);
        }).catch(function (error) {
          setSaveStatus("backupImportFailed", error.message);
          return false;
        });
      }
      state.skipNextBackupConfirm = Boolean(options.skipConfirm);
      backupInput.click();
      return Promise.resolve(null);
    };
    return perform();
  }

  function buildWorkspaceBackup(markdown) {
    return JSON.stringify({
      type: "typora-markdown-studio-backup",
      version: 1,
      product: PRODUCT_NAME,
      appVersion: PRODUCT_VERSION,
      exportedAt: new Date().toISOString(),
      document: {
        title: docTitle.value || DEFAULT_TITLE,
        markdown: typeof markdown === "string" ? markdown : input.value,
        fileName: state.currentFileName || "",
      },
      workspace: {
        theme: state.theme || "light",
        uiStyle: state.uiStyle === "obsidian" ? "obsidian" : "typora",
        mode: state.mode || "write",
        focus: Boolean(state.focus),
        settings: normalizeSettings(state.settings),
        recentDocuments: normalizeRecentDocuments(state.recentDocuments),
      },
      diagnostics: {
        autosave: state.storageDiagnostic || storageDiagnostic("ready", "Autosave ready"),
      },
    }, null, 2);
  }

  function applyWorkspaceBackup(text, fileName, options) {
    options = options || {};
    var backup = parseWorkspaceBackup(text);
    if (!backup) {
      setSaveStatus("invalidBackup");
      return false;
    }
    if (!options.skipConfirm) return confirmDiscardChanges().then(function (ok) {
      return ok ? applyWorkspaceBackup(text, fileName, { skipConfirm: true }) : false;
    });

    beginDocumentReplacement();
    input.value = backup.markdown;
    docTitle.value = backup.title;
    state.theme = backup.theme;
    state.uiStyle = backup.uiStyle;
    state.mode = backup.mode;
    state.focus = backup.focus;
    state.settings = backup.settings;
    state.currentFileName = "";
    state.recentDocuments = backup.recentDocuments;
    state.requiresFileSave = true;
    clearNativeCurrentFile();
    applyShellState();
    applyUiLanguage();
    updateSettingsControls();
    updateAll();
    state.lastPersistedSignature = documentSignature();
    state.history = [];
    state.historyIndex = -1;
    adoptCurrentDocument();
    pushHistory("backup-import", true);
    updateDirtyState();
    saveNow();
    setSaveStatus("backupImported", fileName);
    return true;
  }

  function parseWorkspaceBackup(text) {
    try {
      var raw = JSON.parse(String(text || ""));
      if (!raw || raw.type !== "typora-markdown-studio-backup" || Number(raw.version) !== 1) return null;
      var documentData = raw.document || {};
      var workspace = raw.workspace || {};
      var mode = /^(write|source|read)$/.test(workspace.mode) ? workspace.mode : "write";
      return {
        title: String(documentData.title || DEFAULT_TITLE),
        markdown: String(documentData.markdown || ""),
        fileName: String(documentData.fileName || ""),
        theme: normalizeStoredTheme(workspace.theme),
        uiStyle: workspace.uiStyle === "obsidian" ? "obsidian" : "typora",
        mode: mode,
        focus: Boolean(workspace.focus),
        settings: normalizeSettings(workspace.settings),
        recentDocuments: normalizeRecentDocuments(workspace.recentDocuments),
      };
    } catch (error) {
      return null;
    }
  }

  function buildStandaloneHtmlExport(bare) {
    var title = docTitle.value || "document";
    if (bare) {
      return [
        "<!doctype html>",
        "<html lang=\"" + escapeAttr(getDocumentLanguage()) + "\">",
        "<head>",
        "<meta charset=\"utf-8\" />",
        "<title>" + escapeHtml(title) + "</title>",
        "</head>",
        "<body>",
        "<main class=\"markdown-body\">",
        getExportBodyHtml(),
        "</main>",
        "</body>",
        "</html>",
      ].join("\n");
    }
    var styles = [getExportCss()];
    if (exportKatexCssText) {
      styles.push(exportKatexCssText);
      styles.push(".math-render .katex-display { margin: 0; } .math-render .katex { font-size: 1.15em; }");
    }
    return [
      "<!doctype html>",
      "<html lang=\"" + escapeAttr(getDocumentLanguage()) + "\">",
      "<head>",
      "<meta charset=\"utf-8\" />",
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />",
      "<meta name=\"generator\" content=\"" + escapeAttr(PRODUCT_NAME + " " + PRODUCT_VERSION) + "\" />",
      "<title>" + escapeHtml(title) + "</title>",
      "<style>",
      styles.join("\n"),
      "</style>",
      "</head>",
      "<body>",
      "<main class=\"markdown-body\">",
      getExportBodyHtml(),
      "</main>",
      "<script>",
      getExportScript(),
      "</script>",
      "</body>",
      "</html>",
    ].join("\n");
  }

  function getExportBodyHtml() {
    Array.prototype.forEach.call(preview.querySelectorAll("img"), function (image) {
      var source = documentImageSource(image);
      if (isLocalDocumentImage(source) && !documentImageResources[source]) {
        throw new Error("Cannot export an unavailable local image: " + source + ". Allow the document image folder or embed the image first.");
      }
    });
    var bodyNode = createExportPreviewClone({ disableChecks: true });
    if (state.settings && state.settings.breakExport === "collapse") {
      bodyNode.querySelectorAll("br[data-md-soft-break]").forEach(function (br) {
        br.replaceWith(document.createTextNode(" "));
      });
    }
    return bodyNode.innerHTML;
  }

  function getExportScript() {
    return [
      "(function () {",
      "  document.addEventListener('click', function (event) {",
      "    var target = event.target && event.target.closest ? event.target.closest('.md-callout.is-foldable .callout-title') : null;",
      "    if (!target) return;",
      "    var callout = target.closest('.md-callout');",
      "    if (!callout) return;",
      "    var collapsed = !callout.classList.contains('is-collapsed');",
      "    callout.classList.toggle('is-collapsed', collapsed);",
      "    callout.setAttribute('aria-expanded', collapsed ? 'false' : 'true');",
      "    var marker = callout.querySelector('.callout-fold');",
      "    if (marker) marker.textContent = collapsed ? '-' : '+';",
      "  });",
      "}());",
    ].join("\n");
  }

  function buildPlainTextExport() {
    if (state.mode === "write") syncMarkdownFromPreview();
    var clone = createExportPreviewClone({ plainTextChecks: true });
    clone.removeAttribute("id");
    clone.style.position = "fixed";
    clone.style.left = "-9999px";
    clone.style.top = "0";
    clone.style.width = "720px";
    document.body.appendChild(clone);
    var text = clone.innerText || clone.textContent || "";
    document.body.removeChild(clone);
    return normalizePlainTextExport(text);
  }

  function createExportPreviewClone(options) {
    flushSourceRefresh();
    options = options || {};
    var renderedMath = Boolean(exportKatexCssText);
    var clone = preview.cloneNode(true);
    Array.prototype.forEach.call(clone.querySelectorAll(".md-table-scroll"), function (wrapper) {
      while (wrapper.firstChild) wrapper.parentNode.insertBefore(wrapper.firstChild, wrapper);
      wrapper.remove();
    });
    Array.prototype.forEach.call(clone.querySelectorAll("img"), function (image) {
      var source = documentImageSource(image);
      if (documentImageResources[source]) image.setAttribute("src", documentImageResources[source]);
    });
    if (renderedMath) {
      clone.querySelectorAll(".md-math.math-rendered > pre, .md-diagram.diagram-rendered > pre").forEach(function (node) {
        node.remove();
      });
    } else {
      clone.querySelectorAll(".math-render, .diagram-render").forEach(function (node) {
        node.remove();
      });
      clone.classList.remove("math-rendered", "diagram-rendered");
      clone.querySelectorAll(".math-rendered, .diagram-rendered").forEach(function (node) {
        node.classList.remove("math-rendered", "diagram-rendered");
      });
    }
    var liveChecks = preview.querySelectorAll("input[type=\"checkbox\"]");
    clone.querySelectorAll("input[type=\"checkbox\"]").forEach(function (checkbox, index) {
      if (liveChecks[index] && liveChecks[index].checked) {
        checkbox.setAttribute("checked", "");
      } else {
        checkbox.removeAttribute("checked");
      }
      if (options.plainTextChecks) {
        var marker = document.createTextNode((liveChecks[index] && liveChecks[index].checked ? "[x] " : "[ ] "));
        if (checkbox.parentNode) checkbox.parentNode.replaceChild(marker, checkbox);
      } else if (options.disableChecks) {
        checkbox.setAttribute("disabled", "");
      }
    });
    clone.querySelectorAll(".trailing-paragraph").forEach(function (node) {
      node.remove();
    });
    clone.querySelectorAll(".md-comment").forEach(function (node) {
      node.remove();
    });
    if (options.plainTextChecks) {
      clone.querySelectorAll(".md-callout.is-collapsed").forEach(function (node) {
        node.classList.remove("is-collapsed");
      });
    }
    clone.querySelectorAll("*").forEach(function (node) {
      var remove = [];
      Array.prototype.forEach.call(node.attributes || [], function (attribute) {
        if (/^data-(md|katex|mermaid)-/i.test(attribute.name) || attribute.name === "contenteditable" || attribute.name === "spellcheck") {
          remove.push(attribute.name);
        }
      });
      remove.forEach(function (name) {
        node.removeAttribute(name);
      });
      if (node.classList) {
        if (node.classList.contains("math-render")) node.removeAttribute("tabindex");
        node.classList.remove("is-source-active");
        node.classList.remove("active");
      }
    });
    return clone;
  }

  function normalizePlainTextExport(text) {
    var normalized = String(text || "")
      .replace(/\u00a0/g, " ")
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map(function (line) { return line.replace(/[ \t]+$/g, ""); })
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return normalized ? normalized + "\n" : "";
  }

  function getExportCss() {
    return [
      ":root {",
      "  color-scheme: light;",
      "  --ink: #333333;",
      "  --muted: #777777;",
      "  --bg: #ffffff;",
      "  --paper: #ffffff;",
      "  --line: #e5e5e5;",
      "  --panel-alt: #f8f8f8;",
      "  --accent: #4183c4;",
      "  --gold: #b08800;",
      "  --ok: #1f883d;",
      "  --warn: #9a6700;",
      "  --danger: #cf222e;",
      "  --code: #f8f8f8;",
      "}",
      "* { box-sizing: border-box; }",
      "body {",
      "  margin: 0;",
      "  background: var(--bg);",
      "  color: var(--ink);",
      "  font-family: 'Open Sans', 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif;",
      "}",
      ".markdown-body {",
      "  max-width: 860px;",
      "  margin: 0 auto;",
      "  padding: 48px 28px 72px;",
      "  background: var(--paper);",
      "  min-height: 100vh;",
      "  line-height: 1.6;",
      "  font-size: 17px;",
      "  overflow-wrap: anywhere;",
      "}",
      ".markdown-body > *:first-child { margin-top: 0; }",
      "h1, h2, h3, h4, h5, h6 {",
      "  line-height: 1.4;",
      "  margin: 1rem 0;",
      "  overflow-wrap: normal;",
      "}",
      "h1 { font-size: 2.25em; line-height: 1.2; padding-bottom: 0.3em; border-bottom: 1px solid #eee; }",
      "h2 { font-size: 1.75em; line-height: 1.225; padding-bottom: 0.3em; border-bottom: 1px solid #eee; }",
      "h3 { font-size: 1.5em; }",
      "h4 { font-size: 1.25em; }",
      "h5 { font-size: 1em; }",
      "h6 { font-size: 1em; color: #777; }",
      "p { margin: 0.8em 0; }",
      "a { color: var(--accent); text-decoration: none; }",
      "a:hover { text-decoration: underline; }",
      "code, kbd {",
      "  font-family: Consolas, 'Courier New', monospace;",
      "  font-size: 0.9em;",
      "}",
      "code { background: #f3f4f4; border-radius: 3px; padding: 0.08em 0.3em; }",
      ".hljs-keyword, .hljs-selector-tag, .hljs-literal, .hljs-doctag { color: #a626a4; }",
      ".hljs-built_in, .hljs-type, .hljs-class .hljs-title { color: #c18401; }",
      ".hljs-string, .hljs-regexp, .hljs-addition { color: #50a14f; }",
      ".hljs-number, .hljs-symbol, .hljs-bullet, .hljs-attribute, .hljs-attr { color: #986801; }",
      ".hljs-variable, .hljs-template-variable, .hljs-deletion { color: #e45649; }",
      ".hljs-title, .hljs-function .hljs-title, .hljs-section, .hljs-name { color: #4078f2; }",
      ".hljs-comment, .hljs-quote { color: #a0a1a7; font-style: italic; }",
      "kbd { margin: 0 0.1em; padding: 0.1em 0.6em; color: #242729; background: #fff; border: 1px solid #adb3b9; border-radius: 3px; box-shadow: 0 1px 0 rgba(12,13,14,.2), 0 0 0 2px #fff inset; }",
      "pre { overflow: auto; background: var(--code); border: 1px solid #e7eaed; border-radius: 3px; padding: 8px 0 6px; }",
      ".code-row { display: grid; grid-template-columns: 42px 1fr; min-height: 22px; font-family: Consolas, 'Courier New', monospace; font-size: 13px; }",
      ".code-line-no { color: #777; text-align: right; padding: 0 10px 0 0; border-right: 1px solid #e7eaed; user-select: none; }",
      ".code-line { padding-left: 12px; white-space: pre; }",
      ".code-row.is-highlighted { background: rgba(65, 131, 196, 0.14); }",
      ".code-row.is-highlighted .code-line-no { color: var(--accent); font-weight: 700; }",
      "blockquote { margin: 1em 0; padding: 0 15px; border-left: 4px solid #dfe2e5; color: #777; }",
      "table { width: 100%; border-collapse: collapse; margin: 1.2em 0; font-size: 0.95em; }",
      "th, td { border: 1px solid #dfe2e5; padding: 6px 13px; text-align: left; }",
      "th { background: #f8f8f8; font-weight: bold; }",
      "hr { border: 0; height: 2px; background: #e7e7e7; margin: 16px 0; }",
      ".task-check { width: 15px; height: 15px; margin-right: 7px; vertical-align: -2px; accent-color: var(--accent); }",
      ".md-frontmatter {",
      "  padding: 10px 14px; border-radius: 3px; background: #f7f7f7; color: #777;",
      "  font-family: Consolas, monospace; font-size: 0.85em; margin: 0 0 1em;",
      "}",
      ".frontmatter-row { display: grid; grid-template-columns: 120px 1fr; }",
      ".frontmatter-row > * + * { margin-left: 10px; }",
      ".frontmatter-key { color: #777; font-weight: bold; }",
      ".md-diagram, .md-html-block {",
      "  border: 1px solid #e7eaed; border-radius: 3px; background: #f8f8f8;",
      "  padding: 10px 14px; margin: 1em 0;",
      "}",
      ".diagram-title, .html-title { color: #777; font-weight: bold; }",
      ".callout-title { display: flex; align-items: center; }",
      ".callout-title > * + * { margin-left: 6px; }",
      ".callout-fold { display: inline-grid; width: 18px; height: 18px; place-items: center; color: inherit; font-size: 12px; line-height: 1; }",
      ".md-callout { border-left: 0.25em solid #b08800; padding: 0 1em; margin: 1em 0; }",
      ".md-callout .callout-title { color: #b08800; font-weight: 700; font-size: 0.9em; }",
      ".md-callout.is-foldable .callout-title { cursor: pointer; }",
      ".md-callout.is-collapsed .callout-body { display: none; }",
      ".md-callout.note, .md-callout.info { border-left-color: #0969da; }",
      ".md-callout.note .callout-title, .md-callout.info .callout-title { color: #0969da; }",
      ".md-callout.tip, .md-callout.success { border-left-color: #1f883d; }",
      ".md-callout.tip .callout-title, .md-callout.success .callout-title { color: #1f883d; }",
      ".md-callout.question, .md-callout.warning, .md-callout.warn { border-left-color: #9a6700; }",
      ".md-callout.question .callout-title, .md-callout.warning .callout-title, .md-callout.warn .callout-title { color: #9a6700; }",
      ".md-callout.caution, .md-callout.danger, .md-callout.error { border-left-color: #cf222e; }",
      ".md-callout.caution .callout-title, .md-callout.danger .callout-title, .md-callout.error .callout-title { color: #cf222e; }",
      ".md-callout.important, .md-callout.example { border-left-color: #8250df; }",
      ".md-callout.important .callout-title, .md-callout.example .callout-title { color: #8250df; }",
      ".md-callout.quote { border-left-color: #777; }",
      ".md-callout.quote .callout-title { color: #777; }",
      ".md-diagram pre, .md-math pre, .md-html-block pre { margin: 8px 0 0; padding: 10px; }",
      ".inline-math { border-bottom: 1px dotted var(--accent); color: var(--accent); }",
      ".md-footnotes { font-size: 14px; }",
      ".md-footnotes ol { margin-bottom: 0; }",
      ".footnote-backrefs { display: inline-flex; flex-wrap: wrap; margin-left: 6px; font-size: 12px; }",
      ".footnote-backref { color: #777; }",
      ".md-list-block > :first-child { margin-top: 0; }",
      ".md-list-block > :last-child { margin-bottom: 0; }",
      ".md-list-continuation { margin: 0.45em 0; }",
      ".md-list-continuation > :first-child { margin-top: 0; }",
      ".md-list-continuation > :last-child { margin-bottom: 0; }",
      ".footnote-body > :first-child { margin-top: 0; }",
      ".footnote-body > :last-child { margin-bottom: 0; }",
      ".md-image { max-width: 100%; border-radius: 3px; }",
      ".image-fallback { display: inline-block; border: 1px dashed #e5e5e5; border-radius: 5px; padding: 8px 10px; color: #777; font-size: 13px; }",
      ".wiki-link { border-bottom: 1px dashed #8250df; color: #8250df; }",
      ".wiki-embed { display: inline-flex; align-items: center; max-width: 100%; margin: 2px 0; padding: 6px 9px; border: 1px solid #e5e5e5; border-left: 3px solid #4183c4; border-radius: 5px; background: #fff; color: #333; vertical-align: middle; }",
      ".wiki-embed-label { color: #777; font-size: 11px; font-weight: 700; text-transform: uppercase; }",
      ".wiki-embed-title { overflow-wrap: anywhere; }",
      ".wiki-embed-image { display: inline-block; padding: 8px; }",
      ".wiki-embed-image .wiki-embed-label { display: block; margin-bottom: 6px; }",
      ".wiki-embed-image .md-image { display: block; }",
      "@media (max-width: 720px) {",
      "  .markdown-body { width: 100%; padding: 30px 18px 48px; }",
      "  h1 { font-size: 1.85rem; }",
      "}",
      "@media print {",
      "  body { background: #fff; }",
      "  .markdown-body { max-width: none; min-height: auto; padding: 0; }",
      "}",
    ].join("\n");
  }

  function download(name, extension, content, type) {
    var blob = new Blob([content], { type: type + ";charset=utf-8" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = safeFileName(name) + "." + extension;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
  }

  // ---------- Menu bar construction (declarations live near the top) ----------

  function commandById(id) {
    for (var index = 0; index < commands.length; index += 1) {
      if (commands[index].id === id) return commands[index];
    }
    return null;
  }

  var menubarDocBound = false;

  // The host renders these descriptors with XAML. Commands, translations and
  // user shortcut overrides remain owned by this product adapter.
  function menuEntryId(entry) {
    if (entry.panel) return "panel:" + entry.panel;
    var kind = entry.command ? "command" : entry.mode ? "mode" : entry.theme ? "theme" : "uiStyle";
    return kind + ":" + entry[kind];
  }

  function menuEntryLabel(entry) {
    var isZh = getUiLanguage() === "zh-CN";
    if (entry.command) return commandLabel(commandById(entry.command));
    if (entry.mode) return isZh ? MENU_ZH["mode." + entry.mode] : ({ write: "Write mode", source: "Source mode", read: "Read mode" })[entry.mode];
    if (entry.panel) return isZh ? MENU_ZH["panel." + entry.panel] : entry.label;
    var key = entry.theme ? "theme." + entry.theme : "ui." + entry.uiStyle;
    return isZh && MENU_ZH[key] ? MENU_ZH[key] : (entry.label || entry.theme || entry.uiStyle);
  }

  function describeMenuEntry(entry) {
    if (!entry) return { separator: true };
    var command = entry.command && commandById(entry.command);
    var enabled = !nativeEditorBlocked();
    if (entry.command === "undo") enabled = enabled && Boolean(state.historyIndex > 0 || state.historyPending);
    if (entry.command === "redo") enabled = enabled && state.historyIndex >= 0 && state.historyIndex < state.history.length - 1;
    if (state.mode === "read" && READ_MODE_BLOCKED_COMMANDS[entry.command]) enabled = false;
    var item = { id: menuEntryId(entry), label: menuEntryLabel(entry), icon: (entry.command && MENU_GLYPHS[entry.command]) || "", shortcut: command ? commandShortcutText(command) : "", enabled: Boolean(enabled) };
    if (entry.mode) item.checked = entry.mode === state.mode;
    else if (entry.theme) item.checked = entry.theme === effectiveTheme();
    else if (entry.uiStyle) item.checked = entry.uiStyle === state.uiStyle;
    else if (entry.panel) item.checked = sidePanelVisible(entry.panel);
    else if (entry.command === "focus") item.checked = Boolean(state.focus);
    else if (entry.command === "typewriter") item.checked = Boolean(state.settings && state.settings.typewriter);
    else if (entry.command === "toggleTheme") item.checked = effectiveTheme() === "night";
    return item;
  }

  function nativeEditorBlocked() {
    return Boolean(nativePreferences || nativeShortcuts || nativeProductInfo || modalFrames.length || nativeShell.dialogDepth);
  }

  function buildNativeOutlineSidebar() {
    if (!nativeShell.workspaceEnabled || !sidePanelVisible("outline")) return null;
    var headings = outlineTab === "outline";
    var parsed = state.lastParse || {};
    var items = ((headings ? parsed.outline : parsed.blocks) || []).map(function (item) {
      return {
        line: String(item.line),
        label: headings ? outlineItemText(item) : String(item.text || item.type),
        detail: headings ? "H" + item.level : item.type
      };
    });
    var activeRefLine = Number(state.activeSourceLine || 0);
    var activeLine = "";
    items.forEach(function (item) {
      var itemLine = Number(item.line);
      if (isFinite(itemLine) && itemLine <= activeRefLine) activeLine = String(item.line);
    });
    return {
      visible: true,
      narrow: document.documentElement.getAttribute("data-narrow") === "true",
      closeLabel: document.getElementById("aboutCloseBtn").textContent.trim(),
      jumpLabel: contextText("jumpTo"),
      copyLabel: contextText("copyText"),
      filterLabel: headings ? uiDialogText("outlineFilter") : uiDialogText("blocksFilter"),
      filterEmpty: uiDialogText("outlineFilterEmpty"),
      activeLine: activeLine,
      tab: outlineTab,
      outlineLabel: uiMarkupText("panel.outline"),
      blocksLabel: uiMarkupText("panel.blocks"),
      items: items,
      empty: items.length ? "" : emptyNavigationText(outlineTab)
    };
  }

  function buildNativeShellState() {
    var shellEnabled = !nativeEditorBlocked();
    var goToLineCommand = commandById("goToLine");
    var goToLineShortcut = commandShortcutText(goToLineCommand);
    var findCommand = commandById("find");
    var findShortcut = commandShortcutText(findCommand);
    var settingsCommand = commandById("settings");
    var settingsShortcut = commandShortcutText(settingsCommand);
    var ribbonFilesEl = document.getElementById("ribbonFilesBtn");
    var ribbonSearchEl = document.getElementById("ribbonSearchBtn");
    var ribbonSettingsEl = document.getElementById("ribbonSettingsBtn");
    var modeSwitchEl = document.querySelector(".statusbar .mode-switch");
    return {
      version: 1, enabled: shellEnabled, language: getUiLanguage(),
      webModalBackTarget: webModalBackTarget(),
      inspectorSummary: buildNativeInspectorSummary(),
      inspectorDetail: buildNativeInspectorDetail(),
      outlineSidebar: buildNativeOutlineSidebar(),
      dark: effectiveTheme() === "night", title: docTitle.value,
      dirty: Boolean(state.dirty),
      dirtyLabel: uiDialogText("unsavedChangesTitle"),
      palette: readNativeThemePalette(),
      titleLabel: docTitle.getAttribute("aria-label"), menuLabel: menubarRoot.getAttribute("aria-label"),
      shortcuts: commands.filter(function (command) {
        return /^(File|View|Themes|Help)$/.test(command.group) || /^(find|replace|goToLine)$/.test(command.id);
      }).map(function (command) { return describeMenuEntry({ command: command.id }); }),
      menus: MENUBAR_DEFINITIONS.map(function (definition) {
        return { id: definition.name, label: menuLabelText(definition), items: definition.entries.map(describeMenuEntry) };
      }),
      actions: ["palette", "focus", "toggleTheme"].map(function (id, index) {
        var item = describeMenuEntry({ command: id });
        item.icon = document.getElementById(["paletteBtn", "focusBtn", "themeBtn"][index]).querySelector(".mdl2").textContent;
        return item;
      }),
      status: {
        visible: Boolean(state.settings && state.settings.showStatus && !state.focus),
        navigationVisible: nativeShell.workspaceEnabled && !state.focus,
        navigation: [{ panel: "outline" }, { command: "openDocument" }, { command: "recentFiles" },
          { command: "find" }, { command: "settings" }].map(function (entry) {
          var action = describeMenuEntry(entry);
          if (entry.panel) {
            action.icon = "\uE700";
            action.label = document.getElementById("outlineSidebar").getAttribute("aria-label");
          }
          action.tooltip = action.label + (action.shortcut ? " (" + action.shortcut + ")" : "");
          return action;
        }),
        showWordCount: !(state.settings && state.settings.alwaysWordCount === false),
        dirty: Boolean(state.dirty),
        mode: state.mode,
        modeLabel: modeSwitchEl ? (modeSwitchEl.getAttribute("aria-label") || "View mode") : "View mode",
        modes: ["write", "source", "read"].map(function (modeName) {
          var modeBtn = document.querySelector('.statusbar button[data-mode="' + modeName + '"]');
          return {
            id: "mode:" + modeName,
            mode: modeName,
            label: modeBtn ? modeBtn.textContent : modeName,
            tooltip: modeBtn ? (modeBtn.getAttribute("title") || modeName) : modeName,
            checked: state.mode === modeName,
            enabled: shellEnabled,
          };
        }),
        actions: [
          {
            id: "panel:outline",
            icon: ribbonFilesEl.querySelector(".mdl2").textContent,
            label: ribbonFilesEl.getAttribute("aria-label"),
            tooltip: ribbonFilesEl.getAttribute("title"),
            checked: sidePanelVisible("outline"),
            enabled: shellEnabled,
          },
          {
            id: "command:find",
            icon: ribbonSearchEl ? ribbonSearchEl.querySelector(".mdl2").textContent : "\uE721",
            label: ribbonSearchEl ? (ribbonSearchEl.getAttribute("aria-label") || "Search") : "Search",
            tooltip: commandLabel(findCommand) + (findShortcut ? " (" + findShortcut + ")" : ""),
            enabled: shellEnabled,
          },
          {
            id: "command:settings",
            icon: ribbonSettingsEl ? ribbonSettingsEl.querySelector(".mdl2").textContent : "\uE713",
            label: ribbonSettingsEl ? (ribbonSettingsEl.getAttribute("aria-label") || "Preferences") : "Preferences",
            tooltip: commandLabel(settingsCommand) + (settingsShortcut ? " (" + settingsShortcut + ")" : ""),
            enabled: shellEnabled,
          },
        ],
        wordCount: wordCount.textContent,
        charCount: charCount.textContent,
        readTime: readTime.textContent,
        cursorState: cursorState.textContent,
        cursorTooltip: commandLabel(goToLineCommand) + (goToLineShortcut ? " (" + goToLineShortcut + ")" : ""),
        cursorEnabled: Boolean(shellEnabled && state.mode !== "read"),
        saveState: saveState.textContent,
        saveTooltip: saveState.getAttribute("title") || "",
      },
    };
  }

  function scheduleNativeShellSync() {
    if (!nativeShell.enabled || nativeShell.timer !== null) return;
    nativeShell.timer = window.setTimeout(function () {
      nativeShell.timer = null;
      var model = buildNativeShellState();
      var serialized = JSON.stringify(model);
      if (serialized === nativeShell.lastState) return;
      nativeShell.lastState = serialized;
      callNativeBridge("updateNativeShell", model).catch(function () {
        nativeShell.lastState = "";
      });
    }, 0);
  }

  function captureNativeShellSelection() {
    if (!nativeShell.enabled || nativeEditorBlocked() || state.rendering || state.sourceSwapping) return;
    var visual = state.mode === "write" && window.EditorCore.selection.capture(preview);
    if (state.mode === "write" && !visual) return;
    nativeShell.selection = {
      epoch: state.documentEpoch, mode: state.mode, visual: visual,
      start: input.selectionStart, end: input.selectionEnd, direction: input.selectionDirection
    };
  }

  function executeNativeMenuItem(id, restoreFocus) {
    if (!nativeShell.enabled || nativeEditorBlocked()) return "false";
    var entry = null;
    MENUBAR_DEFINITIONS.some(function (definition) {
      return definition.entries.some(function (candidate) {
        if (!candidate || menuEntryId(candidate) !== id) return false;
        entry = candidate;
        return true;
      });
    });
    if (!entry || !describeMenuEntry(entry).enabled) return "false";
    var saved = nativeShell.menuSelection || nativeShell.selection;
    nativeShell.menuSelection = null;
    if (restoreFocus !== "false" && saved && saved.epoch === state.documentEpoch && saved.mode === state.mode) {
      if (state.mode === "write" && saved.visual) {
        preview.focus();
        window.EditorCore.selection.restore(preview, saved.visual, true);
      } else if (state.mode === "source") {
        input.focus();
        input.setSelectionRange(saved.start, saved.end, saved.direction);
      }
    }
    if (entry.command) dispatchCommand(entry.command, restoreFocus !== "false");
    else if (entry.mode) setMode(entry.mode);
    else if (entry.theme) setTheme(entry.theme);
    else if (entry.uiStyle) setUiStyle(entry.uiStyle);
    else if (entry.panel) toggleSidePanel(entry.panel);
    scheduleNativeShellSync();
    return "true";
  }

  function visibleMenuItems(menu) {
    if (!menu) return [];
    var items = menu.querySelectorAll(".menu-panel .menu-item");
    return Array.prototype.filter.call(items, function (item) {
      return !item.disabled && !item.classList.contains("hidden") && item.style.display !== "none";
    });
  }

  function focusMenuBarItem(name, index) {
    if (!menubarRoot) return;
    var menu = menubarRoot.querySelector('[data-menu="' + name + '"]');
    var items = visibleMenuItems(menu);
    if (!items.length) return;
    var idx = index < 0 ? items.length - 1 : Math.min(items.length - 1, Math.max(0, index || 0));
    items[idx].focus();
  }

  function menuLabelText(definition) {
    if (getUiLanguage() === "zh-CN" && MENU_ZH[definition.name]) return MENU_ZH[definition.name];
    return definition.label;
  }

  function updateMenuBarLabels() {
    if (!menubarRoot) return;
    MENUBAR_DEFINITIONS.forEach(function (definition) {
      var menu = menubarRoot.querySelector('[data-menu="' + definition.name + '"]');
      menu.querySelector(".menu-btn").textContent = menuLabelText(definition);
      var items = menu.querySelector(".menu-panel").children;
      definition.entries.forEach(function (entry, index) {
        if (!entry) return;
        var item = items[index];
        item.querySelector(".menu-item-label").textContent = menuEntryLabel(entry);
        item.querySelector(".menu-item-key").textContent = entry.command ? commandShortcutText(commandById(entry.command)) : "";
      });
    });
    refreshMenuBarChecks();
  }

  function buildMenuBar() {
    menubarRoot = document.getElementById("menuBar");
    if (!menubarRoot) return;
    if (menubarRoot.children.length > 0) {
      updateMenuBarLabels();
      return;
    }
    menubarRoot.innerHTML = "";
    MENUBAR_DEFINITIONS.forEach(function (definition, defIndex) {
      var menu = document.createElement("div");
      menu.className = "menu";
      menu.setAttribute("data-menu", definition.name);
      var button = document.createElement("button");
      button.type = "button";
      button.className = "menu-btn";
      button.textContent = menuLabelText(definition);
      button.setAttribute("aria-haspopup", "true");
      button.setAttribute("aria-expanded", "false");
      button.addEventListener("click", function (event) {
        event.stopPropagation();
        if (openMenuName === definition.name) {
          closeMenuBarMenus();
        } else {
          openMenuBarMenu(definition.name);
        }
      });
      button.addEventListener("keydown", function (event) {
        if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openMenuBarMenu(definition.name);
          focusMenuBarItem(definition.name, 0);
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          openMenuBarMenu(definition.name);
          focusMenuBarItem(definition.name, -1);
        } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          var dir = event.key === "ArrowRight" ? 1 : -1;
          var nextDef = MENUBAR_DEFINITIONS[(defIndex + dir + MENUBAR_DEFINITIONS.length) % MENUBAR_DEFINITIONS.length];
          var nextBtn = menubarRoot.querySelector('[data-menu="' + nextDef.name + '"] .menu-btn');
          if (openMenuName) {
            openMenuBarMenu(nextDef.name);
            focusMenuBarItem(nextDef.name, 0);
          } else if (nextBtn) {
            nextBtn.focus();
          }
        }
      });
      button.addEventListener("mouseenter", function () {
        if (openMenuName && openMenuName !== definition.name) openMenuBarMenu(definition.name);
      });
      var panel = document.createElement("div");
      panel.className = "menu-panel hidden";
      panel.setAttribute("role", "menu");
      definition.entries.forEach(function (entry) {
        if (!entry) {
          var separator = document.createElement("div");
          separator.className = "menu-separator";
          panel.appendChild(separator);
          return;
        }
        var item = document.createElement("button");
        item.type = "button";
        item.className = "menu-item";
        item.setAttribute("role", "menuitem");
        var label = document.createElement("span");
        label.className = "menu-item-label";
        var shortcut = document.createElement("span");
        shortcut.className = "menu-item-key";
        var command = null;
        if (entry.command) command = commandById(entry.command);
        if (command) {
          if (entry.domId) item.id = entry.domId;
          item.setAttribute("data-command", command.id);
          shortcut.textContent = commandShortcutText(command);
          item.addEventListener("click", function (event) {
            event.stopPropagation();
            closeMenuBarMenus();
            dispatchCommand(command.id);
          });
        } else if (entry.mode) {
          item.setAttribute("data-mode", entry.mode);
          item.addEventListener("click", function (event) {
            event.stopPropagation();
            closeMenuBarMenus();
            setMode(entry.mode);
          });
        } else if (entry.panel) {
          item.setAttribute("data-side-panel", entry.panel);
          item.setAttribute("role", "menuitemcheckbox");
          item.addEventListener("click", function (event) {
            event.stopPropagation();
            closeMenuBarMenus();
            toggleSidePanel(entry.panel);
          });
        } else if (entry.theme) {
          item.setAttribute("data-theme-entry", entry.theme);
          item.addEventListener("click", function (event) {
            event.stopPropagation();
            closeMenuBarMenus();
            setTheme(entry.theme);
          });
        } else if (entry.uiStyle) {
          item.setAttribute("data-ui-style", entry.uiStyle);
          item.addEventListener("click", function (event) {
            event.stopPropagation();
            closeMenuBarMenus();
            setUiStyle(entry.uiStyle);
          });
        }
        label.textContent = menuEntryLabel(entry);
        item.appendChild(label);
        item.appendChild(shortcut);
        panel.appendChild(item);
      });
      menu.appendChild(button);
      menu.appendChild(panel);
      menubarRoot.appendChild(menu);
    });
    if (!menubarDocBound) {
      menubarDocBound = true;
      document.addEventListener("click", function (event) {
        if (menubarRoot && !menubarRoot.contains(event.target)) closeMenuBarMenus();
      });
    }
    refreshSidePanelMenuChecks();
    refreshMenuBarChecks();
  }

  function refreshSidePanelMenuChecks() {
    if (!menubarRoot) return;
    menubarRoot.querySelectorAll("[data-side-panel]").forEach(function (item) {
      var visible = sidePanelVisible(item.getAttribute("data-side-panel"));
      item.classList.toggle("checked", visible);
      item.setAttribute("aria-checked", String(visible));
    });
  }

  function refreshMenuBarChecks() {
    scheduleNativeShellSync();
    if (!menubarRoot) return;
    menubarRoot.querySelectorAll("[data-mode]").forEach(function (item) {
      var active = item.getAttribute("data-mode") === state.mode;
      item.classList.toggle("checked", active);
      item.setAttribute("aria-checked", active ? "true" : "false");
    });
    menubarRoot.querySelectorAll('[data-command="focus"]').forEach(function (item) {
      var active = Boolean(state.focus);
      item.classList.toggle("checked", active);
      item.setAttribute("aria-checked", active ? "true" : "false");
    });
    menubarRoot.querySelectorAll('[data-command="typewriter"]').forEach(function (item) {
      var active = Boolean(state.settings && state.settings.typewriter);
      item.classList.toggle("checked", active);
      item.setAttribute("aria-checked", active ? "true" : "false");
    });
    menubarRoot.querySelectorAll("[data-ui-style]").forEach(function (item) {
      var active = item.getAttribute("data-ui-style") === state.uiStyle;
      item.classList.toggle("checked", active);
      item.setAttribute("aria-checked", active ? "true" : "false");
    });
    var currentTheme = effectiveTheme();
    menubarRoot.querySelectorAll("[data-theme-entry]").forEach(function (item) {
      var active = item.getAttribute("data-theme-entry") === currentTheme;
      item.classList.toggle("checked", active);
      item.setAttribute("aria-checked", active ? "true" : "false");
    });
  }

  function openMenuBarMenu(name) {
    if (!menubarRoot) return;
    closeMenuBarMenus();
    refreshMenuBarChecks();
    var menu = menubarRoot.querySelector('[data-menu="' + name + '"]');
    if (!menu) return;
    menu.querySelector(".menu-panel").classList.remove("hidden");
    menu.querySelector(".menu-btn").setAttribute("aria-expanded", "true");
    openMenuName = name;
    positionMenuBarPanel();
  }

  function positionMenuBarPanel() {
    if (!menubarRoot || !openMenuName) return;
    var menu = menubarRoot.querySelector('[data-menu="' + openMenuName + '"]');
    var panel = menu.querySelector(".menu-panel");
    var anchor = menu.querySelector(".menu-btn").getBoundingClientRect();
    var scale = clampNumber(state.settings && state.settings.zoom, 50, 300, 100) / 100;
    var inset = 8;
    panel.style.maxWidth = (innerWidth / scale - 2 * inset) + "px";
    panel.style.maxHeight = Math.max(0, (innerHeight - anchor.bottom) / scale - inset - 4) + "px";
    panel.style.top = (anchor.bottom / scale + 4) + "px";
    panel.style.left = Math.max(inset, Math.min(anchor.left / scale, (innerWidth - panel.getBoundingClientRect().width) / scale - inset)) + "px";
  }

  function closeMenuBarMenus() {
    if (!menubarRoot) return;
    menubarRoot.querySelectorAll(".menu-panel").forEach(function (panel) {
      panel.classList.add("hidden");
    });
    menubarRoot.querySelectorAll(".menu-btn").forEach(function (button) {
      button.setAttribute("aria-expanded", "false");
    });
    openMenuName = null;
  }

  // ---------- Context menu (replaces all hover toolbars) ----------
  function ensureContextMenu() {
    if (!contextMenuEl) {
      contextMenuEl = document.createElement("div");
      contextMenuEl.className = "context-menu hidden";
      contextMenuEl.setAttribute("role", "menu");
      contextMenuEl.addEventListener("mousedown", function (event) {
        event.preventDefault();
      });
      contextMenuEl.addEventListener("keydown", function (event) {
        if (contextMenuEl.classList.contains("hidden")) return;
        var items = Array.prototype.slice.call(contextMenuEl.querySelectorAll("button.menu-item:not(:disabled)"));
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          hideContextMenu();
          (state.mode === "source" ? input : preview).focus();
          return;
        }
        if (!items.length) return;
        var currentIndex = items.indexOf(document.activeElement);
        if (event.key === "ArrowDown") {
          event.preventDefault();
          items[currentIndex < 0 ? 0 : (currentIndex + 1) % items.length].focus();
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          items[currentIndex <= 0 ? items.length - 1 : currentIndex - 1].focus();
        } else if (event.key === "Home") {
          event.preventDefault();
          items[0].focus();
        } else if (event.key === "End") {
          event.preventDefault();
          items[items.length - 1].focus();
        }
      });
      document.addEventListener("click", function (event) {
        if (contextMenuEl && !contextMenuEl.contains(event.target)) hideContextMenu();
      });
      document.addEventListener("scroll", function () {
        hideContextMenu();
      }, true);
      document.body.appendChild(contextMenuEl);
    }
    return contextMenuEl;
  }

  function hideContextMenu() {
    if (contextMenuEl) contextMenuEl.classList.add("hidden");
  }

  function contextMenuItem(labelText, shortcutText, onClick, disabled) {
    var item = document.createElement("button");
    item.type = "button";
    item.className = "menu-item";
    item.setAttribute("role", "menuitem");
    if (disabled) {
      item.disabled = true;
      item.setAttribute("aria-disabled", "true");
    }
    var label = document.createElement("span");
    label.className = "menu-item-label";
    label.textContent = labelText;
    var shortcut = document.createElement("span");
    shortcut.className = "menu-item-key";
    shortcut.textContent = shortcutText || "";
    item.appendChild(label);
    item.appendChild(shortcut);
    item.addEventListener("click", function () {
      if (item.disabled) return;
      hideContextMenu();
      closeMenuBarMenus();
      onClick();
    });
    return item;
  }

  function contextMenuSeparator() {
    var separator = document.createElement("div");
    separator.className = "menu-separator";
    return separator;
  }

  function normalizeContextMenuItems(items) {
    var result = [];
    (items || []).forEach(function (entry) {
      if (!entry) {
        if (result.length && result[result.length - 1] !== null) result.push(null);
        return;
      }
      if (Array.isArray(entry.children)) {
        var children = normalizeContextMenuItems(entry.children);
        if (!children.length) return;
        result.push({ label: entry.label, icon: entry.icon || "", enabled: entry.enabled !== false, children: children });
        return;
      }
      result.push({
        label: entry.label || "",
        icon: entry.icon || "",
        shortcut: entry.shortcut || "",
        enabled: entry.enabled !== false,
        action: entry.action,
      });
    });
    while (result.length && result[0] === null) result.shift();
    while (result.length && result[result.length - 1] === null) result.pop();
    return result;
  }

  function commandContextItem(commandId, overrideAction) {
    var cmd = commandById(commandId);
    if (!cmd) return null;
    var blocked = state.mode === "read" && Boolean(READ_MODE_BLOCKED_COMMANDS[commandId]);
    return {
      label: commandLabel(cmd),
      icon: MENU_GLYPHS[commandId] || "",
      shortcut: commandShortcutText(cmd),
      enabled: !blocked,
      action: overrideAction || function () { dispatchCommand(commandId); },
    };
  }

  function openWebContextMenuAt(x, y, items) {
    var menu = ensureContextMenu();
    menu.innerHTML = "";
    items.forEach(function (entry) {
      if (!entry) {
        menu.appendChild(contextMenuSeparator());
        return;
      }
      if (Array.isArray(entry.children)) {
        var group = document.createElement("div");
        group.className = "context-menu-group";
        var sublabel = document.createElement("div");
        sublabel.className = "context-menu-sublabel";
        sublabel.textContent = entry.label;
        group.appendChild(sublabel);
        entry.children.forEach(function (child) {
          if (!child) group.appendChild(contextMenuSeparator());
          else group.appendChild(contextMenuItem(child.label, child.shortcut, child.action, child.enabled === false));
        });
        menu.appendChild(group);
        return;
      }
      menu.appendChild(contextMenuItem(entry.label, entry.shortcut, entry.action, entry.enabled === false));
    });
    menu.classList.remove("hidden");
    var scale = clampNumber(state.settings && state.settings.zoom, 50, 300, 100) / 100;
    var inset = 8;
    var pointX = (Number(x) || inset) / scale;
    var pointY = (Number(y) || inset) / scale;
    var viewportW = window.innerWidth / scale;
    var viewportH = window.innerHeight / scale;
    menu.style.maxWidth = Math.max(160, viewportW - 2 * inset) + "px";
    menu.style.maxHeight = Math.max(120, viewportH - 2 * inset) + "px";
    var width = menu.offsetWidth || 250;
    var height = menu.offsetHeight || 200;
    var left = Math.min(pointX, viewportW - width - inset);
    var top = Math.min(pointY, viewportH - height - inset);
    menu.style.left = Math.max(inset, left) + "px";
    menu.style.top = Math.max(inset, top) + "px";
    var firstItem = menu.querySelector("button.menu-item:not(:disabled)");
    if (firstItem) firstItem.focus();
  }

  function clearNativeContextMenu(contextId) {
    if (!nativeShell.contextMenu || nativeShell.contextMenu.id !== contextId) return "false";
    nativeShell.contextMenu = null;
    return "true";
  }

  function executeNativeContextMenuItem(contextId, id) {
    if (!nativeShell.contextMenusEnabled || nativeEditorBlocked()) return "false";
    var context = nativeShell.contextMenu;
    if (!context || context.id !== contextId) return "false";
    if (context.epoch !== state.documentEpoch || context.mode !== state.mode) {
      clearNativeContextMenu(contextId);
      return "false";
    }
    var fn = context.actions[id];
    if (typeof fn !== "function") return "false";
    var saved = context.selection;
    clearNativeContextMenu(contextId);
    if (saved && saved.epoch === state.documentEpoch && saved.mode === state.mode) {
      if (state.mode === "write" && saved.visual) {
        preview.focus();
        window.EditorCore.selection.restore(preview, saved.visual, true);
      } else if (state.mode === "source") {
        input.focus();
        input.setSelectionRange(saved.start, saved.end, saved.direction);
      }
    }
    fn();
    scheduleNativeShellSync();
    return "true";
  }

  function openContextMenuAt(x, y, items) {
    var normalized = normalizeContextMenuItems(items);
    if (!normalized.length) return;
    if (nativeShell.contextMenusEnabled) {
      flushEditorInput();
      captureNativeShellSelection();
      var context = {
        id: String(nativeShell.nextContextMenuId++),
        epoch: state.documentEpoch,
        mode: state.mode,
        selection: nativeShell.selection,
        actions: Object.create(null),
      };
      var nextIndex = 0;
      var serialize = function (list) {
        return list.map(function (entry) {
          if (!entry) return { separator: true };
          if (Array.isArray(entry.children)) {
            return {
              label: entry.label,
              icon: entry.icon || "",
              enabled: entry.enabled !== false,
              items: serialize(entry.children),
            };
          }
          var id = "ctx-" + nextIndex;
          nextIndex += 1;
          if (entry.enabled !== false && typeof entry.action === "function") context.actions[id] = entry.action;
          return {
            id: id,
            label: entry.label,
            icon: entry.icon || "",
            shortcut: entry.shortcut || "",
            enabled: entry.enabled !== false,
          };
        });
      };
      nativeShell.contextMenu = context;
      var payload = {
        contextId: context.id,
        x: Number(x) || 0,
        y: Number(y) || 0,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        dark: effectiveTheme() === "night",
        language: getUiLanguage(),
        items: serialize(normalized),
      };
      var fallback = function () {
        if (clearNativeContextMenu(context.id) === "true" && !nativeEditorBlocked() &&
          context.epoch === state.documentEpoch && context.mode === state.mode) {
          openWebContextMenuAt(x, y, normalized);
        }
      };
      callNativeBridge("showNativeContextMenu", payload).then(function (result) {
        if (!result || result.shown !== true) fallback();
      }, fallback);
      return;
    }
    openWebContextMenuAt(x, y, normalized);
  }

  function selectAllVisualContent() {
    preview.focus();
    if (state.mode === "write" && document.execCommand) {
      try {
        if (document.execCommand("selectAll", false, null)) return;
      } catch (error) { /* fallback to range selection */ }
    }
    var selection = window.getSelection && window.getSelection();
    if (!selection) return;
    var range = document.createRange();
    range.selectNodeContents(preview);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function copyVisualSelection() {
    preview.focus();
    var selection = window.getSelection && window.getSelection();
    if (!selection || !selection.rangeCount || selection.isCollapsed) return;
    copyTextToClipboard(selection.toString(), "copied");
  }

  function cutVisualSelection() {
    preview.focus();
    var selection = window.getSelection && window.getSelection();
    if (!selection || !selection.rangeCount || selection.isCollapsed) return;
    copyTextToClipboard(selection.toString(), "copied");
    if (!document.execCommand || !document.execCommand("delete", false, null)) {
      selection.getRangeAt(0).deleteContents();
    }
    syncAndRefreshPreview();
    setSaveStatus("edited");
    flushHistory("visual-cut");
  }

  function handleDocumentContextMenuGuard(event) {
    if (!nativeShell.contextMenusEnabled || event.defaultPrevented) return;
    var rawTarget = event.target;
    var target = rawTarget && rawTarget.nodeType === 3 ? rawTarget.parentElement : rawTarget;
    if (target && target.closest && target.closest("input, textarea") && !preview.contains(target) && target !== input) {
      return;
    }
    event.preventDefault();
  }

  function handleVisualContextMenu(event) {
    if (nativeEditorBlocked()) return;
    if (state.mode !== "write" && state.mode !== "read") return;
    event.preventDefault();
    closeMenuBarMenus();
    hideContextMenu();
    hideVisualInlineToolbar();
    hideVisualFrontmatterPopover();
    hideVisualFootnotePopover();
    hideVisualCalloutPopover();
    hideVisualImagePopover();
    hideVisualReferencePopover();
    hideVisualWikiPopover();
    hideVisualKbdPopover();
    hideVisualMathPopover();
    hideVisualDiagramPopover();
    var rawTarget = event.target;
    var target = rawTarget && rawTarget.nodeType === 3 ? rawTarget.parentElement : rawTarget;
    var linkEl = target && target.closest ? target.closest("a[href]") : null;
    var rawHref = linkEl && preview.contains(linkEl) ? linkEl.getAttribute("href") : "";
    var safeHref = rawHref ? sanitizeExternalUrl(rawHref) : "";
    var selectionObj = window.getSelection ? window.getSelection() : null;
    var selectedRaw = selectionObj ? String(selectionObj) : "";
    var selectionText = selectedRaw.trim();
    if (state.mode === "read") {
      var readItems = [];
      if (safeHref) {
        readItems.push(
          { label: contextText("openLink"), icon: MENU_GLYPHS.openLink, enabled: true, action: function () { openExternalLink(safeHref); } },
          { label: contextText("copyLink"), icon: MENU_GLYPHS.copyLink, enabled: true, action: function () { copyTextToClipboard(safeHref, "copied"); } },
          null
        );
      }
      if (selectedRaw) {
        readItems.push({ label: contextText("copy"), icon: MENU_GLYPHS.copy, shortcut: "Ctrl+C", enabled: true, action: copyVisualSelection });
        readItems.push(null);
      }
      readItems.push({ label: contextText("selectAll"), icon: MENU_GLYPHS.selectAll, shortcut: "Ctrl+A", enabled: true, action: selectAllVisualContent });
      openContextMenuAt(event.clientX, event.clientY, readItems);
      return;
    }
    var items = [];
    if (safeHref) {
      items.push(
        { label: contextText("openLink"), icon: MENU_GLYPHS.openLink, enabled: true, action: function () { openExternalLink(safeHref); } },
        { label: contextText("copyLink"), icon: MENU_GLYPHS.copyLink, enabled: true, action: function () { copyTextToClipboard(safeHref, "copied"); } },
        null
      );
    }
    if (selectedRaw) {
      items.push(
        { label: contextText("cut"), icon: MENU_GLYPHS.cut, shortcut: "Ctrl+X", enabled: true, action: cutVisualSelection },
        { label: contextText("copy"), icon: MENU_GLYPHS.copy, shortcut: "Ctrl+C", enabled: true, action: copyVisualSelection }
      );
    }
    items.push(
      { label: contextText("paste"), icon: MENU_GLYPHS.paste, shortcut: "Ctrl+V", enabled: true, action: pasteAsPlainText },
      null
    );
    var block = target && preview.contains(target) ? getVisualTopBlock(target) : null;
    state.visualBlock = block || state.visualBlock;
    if (selectionText) {
      items.push(
        commandContextItem("bold"),
        commandContextItem("italic"),
        commandContextItem("strike"),
        commandContextItem("mark"),
        commandContextItem("code"),
        commandContextItem("link"),
        null
      );
    }
    var cell = target && target.closest ? target.closest("td, th") : null;
    var table = cell && cell.closest ? cell.closest("table") : null;
    if (cell && table && preview.contains(table)) {
      state.visualTable = table;
      state.visualTableCell = cell;
      items.push({
        label: contextText("table"),
        icon: MENU_GLYPHS.table,
        children: [
          { label: contextText("rowAbove"), action: function () { dispatchTableContextAction("row-above"); } },
          { label: contextText("rowBelow"), action: function () { dispatchTableContextAction("row-below"); } },
          { label: contextText("colLeft"), action: function () { dispatchTableContextAction("col-left"); } },
          { label: contextText("colRight"), action: function () { dispatchTableContextAction("col-right"); } },
          null,
          { label: contextText("alignLeft"), icon: "\uE8E4", action: function () { dispatchTableContextAction("align-left"); } },
          { label: contextText("alignCenter"), icon: "\uE8E3", action: function () { dispatchTableContextAction("align-center"); } },
          { label: contextText("alignRight"), icon: "\uE8E2", action: function () { dispatchTableContextAction("align-right"); } },
          null,
          { label: contextText("deleteRow"), icon: MENU_GLYPHS.deleteBlock, action: function () { dispatchTableContextAction("delete-row"); } },
          { label: contextText("deleteCol"), icon: MENU_GLYPHS.deleteBlock, action: function () { dispatchTableContextAction("delete-col"); } },
        ],
      }, null);
    }
    var pre = target && target.closest ? target.closest("pre") : null;
    if (pre && preview.contains(pre) && !(pre.classList && pre.classList.contains("md-math")) && !(pre.classList && pre.classList.contains("md-diagram"))) {
      state.visualCodeBlock = pre;
      visualCodeLang.value = pre.getAttribute("data-lang") || "text";
      items.push(
        { label: contextText("codeLanguage"), icon: MENU_GLYPHS.codeLanguage, action: function () {
          state.visualCodeBlock = pre;
          var currentLang = pre.getAttribute("data-lang") || "";
          if (nativeShell.enabled) {
            showPromptDialog(contextText("codeLanguage"), currentLang, contextText("codeLanguage")).then(function (nextLang) {
              if (nextLang === null) return;
              state.visualCodeBlock = pre;
              visualCodeLang.value = nextLang;
              applyVisualCodeLanguage();
            });
            return;
          }
          visualCodeLang.value = currentLang || "text";
          positionVisualCodeToolbar(pre);
          visualCodeToolbar.classList.remove("hidden");
          visualCodeLang.focus();
        } },
        { label: contextText("copyCode"), icon: MENU_GLYPHS.copyCode, action: function () { copyVisualCodeBlock(); } },
        { label: contextText("convertToText"), icon: MENU_GLYPHS.convertToText, action: function () { convertVisualCodeToParagraph(); } },
        null
      );
    }
    if (block && !(block.classList && (block.classList.contains("md-math") || block.classList.contains("md-diagram")))) {
      if (canTransformVisualBlock(block)) {
        var transformChildren = ["h1", "h2", "h3", "h4", "h5", "h6", "paragraph", "quote", "bullet", "ordered", "codeblock", "callout"].map(function (type) {
          return {
            label: blockTransformLabel(type),
            action: function () { runVisualBlockTransform(type, block); },
          };
        });
        items.push({ label: contextText("turnInto"), icon: MENU_GLYPHS.turnInto, children: transformChildren }, null);
      }
      var moveUpCmd = commandById("moveUp");
      var moveDownCmd = commandById("moveDown");
      var dupCmd = commandById("duplicate");
      var delCmd = commandById("deleteBlock");
      items.push(
        { label: contextText("insertBlockBelow"), icon: MENU_GLYPHS.insertBlockBelow, action: function () { runVisualBlockAction("insert", block); } },
        { label: contextText("moveUp"), icon: MENU_GLYPHS.moveUp, shortcut: moveUpCmd ? commandShortcutText(moveUpCmd) : "Alt+Up", action: function () { runVisualBlockAction("up", block); } },
        { label: contextText("moveDown"), icon: MENU_GLYPHS.moveDown, shortcut: moveDownCmd ? commandShortcutText(moveDownCmd) : "Alt+Down", action: function () { runVisualBlockAction("down", block); } },
        { label: contextText("duplicate"), icon: MENU_GLYPHS.duplicate, shortcut: dupCmd ? commandShortcutText(dupCmd) : "Ctrl+Shift+D", action: function () { runVisualBlockAction("duplicate", block); } },
        { label: contextText("deleteBlock"), icon: MENU_GLYPHS.deleteBlock, shortcut: delCmd ? commandShortcutText(delCmd) : "Ctrl+Shift+Backspace", action: function () { runVisualBlockAction("delete", block); } },
        null
      );
    }
    items.push({ label: contextText("selectAll"), icon: MENU_GLYPHS.selectAll, shortcut: "Ctrl+A", action: selectAllVisualContent });
    openContextMenuAt(event.clientX, event.clientY, items);
  }

  function dispatchTableContextAction(action) {
    var button = document.createElement("button");
    button.setAttribute("data-table-action", action);
    var synthetic = { target: button, preventDefault: function () {} };
    handleVisualTableAction(synthetic);
  }

  function blockTransformLabel(type) {
    if (/^h[1-6]$/.test(type)) return contextText("headingN") + type.slice(1);
    if (type === "paragraph") return contextText("paragraph");
    if (type === "quote") return contextText("quote");
    if (type === "bullet") return contextText("bullet");
    if (type === "ordered") return contextText("ordered");
    if (type === "codeblock") return contextText("codeblock");
    if (type === "callout") return contextText("callout");
    return type;
  }

  function cutSourceSelection() {
    var start = input.selectionStart;
    var end = input.selectionEnd;
    if (end <= start) return;
    copyTextToClipboard(input.value.slice(start, end), "copied");
    setInputValue(input.value.slice(0, start) + input.value.slice(end), start, start);
  }

  function copySourceSelection() {
    var start = input.selectionStart;
    var end = input.selectionEnd;
    if (end <= start) return;
    copyTextToClipboard(input.value.slice(start, end), "copied");
  }

  function handleSourceContextMenu(event) {
    if (nativeEditorBlocked()) return;
    var value = input.value;
    var start = input.selectionStart;
    var end = input.selectionEnd;
    var hasSelection = end > start;
    event.preventDefault();
    closeMenuBarMenus();
    hideContextMenu();
    hideVisualInlineToolbar();
    var items = [
      { label: contextText("cut"), icon: MENU_GLYPHS.cut, shortcut: "Ctrl+X", enabled: hasSelection, action: cutSourceSelection },
      { label: contextText("copy"), icon: MENU_GLYPHS.copy, shortcut: "Ctrl+C", enabled: hasSelection, action: copySourceSelection },
      { label: contextText("paste"), icon: MENU_GLYPHS.paste, shortcut: "Ctrl+V", enabled: true, action: pasteClipboardIntoInput },
      commandContextItem("pastePlainText"),
      null,
      { label: contextText("selectAll"), icon: MENU_GLYPHS.selectAll, shortcut: "Ctrl+A", enabled: true, action: function () { input.focus(); input.select(); } }
    ];
    if (hasSelection) {
      items.push(
        null,
        commandContextItem("bold"),
        commandContextItem("italic"),
        commandContextItem("strike"),
        commandContextItem("code"),
        commandContextItem("link")
      );
    }
    var before = value.slice(0, start);
    var lineStart = before.lastIndexOf("\n") + 1;
    var lineText = value.slice(lineStart).split("\n")[0] || "";
    var paragraphCmd = commandById("paragraph");
    var quoteCmd = commandById("quote");
    var lineItems = [];
    if (/^\s*#{1,6}\s/.test(lineText)) {
      lineItems.push({ label: contextText("removeHeading"), icon: MENU_GLYPHS.removeHeading, shortcut: paragraphCmd ? commandShortcutText(paragraphCmd) : "Ctrl+0", action: function () { dispatchCommand("paragraph"); } });
    }
    if (/^([-+*]|\d+[.)])\s/.test(lineText.trim())) {
      lineItems.push({ label: contextText("toggleList"), icon: MENU_GLYPHS.toggleList, action: function () { dispatchCommand("bullet"); } });
    }
    if (/^>\s?/.test(lineText.trim())) {
      lineItems.push({ label: contextText("removeQuote"), icon: MENU_GLYPHS.removeQuote, shortcut: quoteCmd ? commandShortcutText(quoteCmd) : "Ctrl+Shift+Q", action: function () { dispatchCommand("quote"); } });
    }
    if (lineItems.length) {
      items.push(null);
      lineItems.forEach(function (entry) { items.push(entry); });
    }
    openContextMenuAt(event.clientX, event.clientY, items);
  }

  function pasteClipboardIntoInput() {
    if (hasNativeBridge()) {
      callNativeBridge("getClipboardText").then(function (result) {
        if (!result || !result.ok || !result.text) return;
        insertTextAtCursor(result.text);
      }).catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (text) {
        if (!text) return;
        insertTextAtCursor(text);
      }).catch(function () {});
    }
  }

  function insertTextAtCursor(text) {
    var start = input.selectionStart;
    var end = input.selectionEnd;
    input.value = input.value.slice(0, start) + text + input.value.slice(end);
    input.selectionStart = input.selectionEnd = start + text.length;
    input.focus();
    updateAll();
    scheduleSave();
    flushHistory("source-paste");
  }

  function closeMenusExcept(keep) {
    [slashMenu, visualSlashMenu, tablePicker].forEach(function (menu) {
      if (menu !== keep) menu.classList.add("hidden");
    });
    if (keep !== visualSlashMenu) state.visualSlashBlock = null;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function decodeHtmlText(value) {
    var element = document.createElement("textarea");
    element.innerHTML = String(value || "");
    return element.value;
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/`/g, "&#96;");
  }

  function normalizeMarkdownInlineText(value) {
    return String(value || "").replace(/[\r\n[\]]+/g, " ").replace(/\s+/g, " ").trim();
  }

  function normalizeMarkdownWikiPart(value) {
    return String(value || "").replace(/[\r\n[\]|]+/g, " ").replace(/\s+/g, " ").trim();
  }

  function formatMarkdownWikiSyntax(target, alias, embedded) {
    var wikiTarget = normalizeMarkdownWikiPart(target) || (embedded ? "Embed" : "Page");
    var wikiAlias = normalizeMarkdownWikiPart(alias || "");
    return (embedded ? "![[" : "[[") + wikiTarget + (wikiAlias && wikiAlias !== wikiTarget ? "|" + wikiAlias : "") + "]]";
  }

  function normalizeInlineMathSource(value) {
    return String(value || "").replace(/[\r\n$]+/g, " ").replace(/\s+/g, " ").trim() || "x";
  }

  function normalizeKbdText(value) {
    return String(value || "").replace(/[\r\n<>]+/g, " ").replace(/\s+/g, " ").trim() || "Key";
  }

  function normalizeAutolinkText(value) {
    return String(value || "").trim().replace(/&amp;/g, "&");
  }

  function isAutolinkEquivalent(label, href) {
    var text = normalizeAutolinkText(label);
    var target = normalizeAutolinkText(href);
    return !!text && text === target && /^(https?:\/\/|mailto:)/i.test(target);
  }

  function isAngleAutolinkEquivalent(label, href, raw) {
    var text = normalizeAutolinkText(label);
    var target = normalizeAutolinkText(raw);
    var link = normalizeAutolinkText(href);
    if (!target || text !== target) return false;
    if (/^(https?:\/\/|mailto:)/i.test(target)) return link === target;
    if (isMarkdownEmailAutolinkTarget(target)) {
      return link === "mailto:" + target;
    }
    return false;
  }

  function isWwwAutolinkEquivalent(label, href, raw) {
    var text = normalizeAutolinkText(label);
    var target = normalizeAutolinkText(raw);
    var link = normalizeAutolinkText(href);
    return /^www\./i.test(target) && text === target && link === "https://" + target;
  }

  function isEmailAutolinkEquivalent(label, href, raw) {
    var text = normalizeAutolinkText(label);
    var target = normalizeAutolinkText(raw);
    var link = normalizeAutolinkText(href);
    return isMarkdownEmailAutolinkTarget(target) && text === target && link === "mailto:" + target;
  }

  function normalizeMarkdownDestination(value) {
    return String(value || "").trim().replace(/\s+/g, "%20").replace(/[()]/g, function (character) {
      return character === "(" ? "%28" : "%29";
    });
  }

  function normalizeMarkdownTitle(value) {
    return String(value || "").replace(/\r\n?|\n/g, " ");
  }

  function escapeMarkdownTitle(value) {
    return normalizeMarkdownTitle(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  }

  function normalizeMarkdownLabel(value) {
    return String(value || "").replace(/[\r\n[\]]+/g, " ").replace(/\s+/g, " ").trim() || "note";
  }

  function renderSetextHeadingUnderline(text, level) {
    var marker = Number(level) === 1 ? "=" : "-";
    var width = String(text || "").replace(/\s+/g, " ").trim().length;
    return marker.repeat(Math.max(3, width));
  }

  function renderIndentedCodeBlockMarkdown(code) {
    return String(code || "").split("\n").map(function (line) {
      return "    " + line;
    }).join("\n");
  }

  function renderFencedCodeBlockMarkdown(info, code, fenceMarker) {
    var body = String(code || "");
    var fence = createMarkdownCodeFence(fenceMarker, body);
    var cleanInfo = normalizeMarkdownFenceInfo(info, fence);
    return fence + (cleanInfo ? cleanInfo : "") + "\n" + body + "\n" + fence;
  }

  function createMarkdownCodeFence(fenceMarker, code) {
    var marker = String(fenceMarker || "");
    var character = marker.charAt(0) === "~" ? "~" : "`";
    var minimum = marker && /^(`{3,}|~{3,})$/.test(marker) ? marker.length : 3;
    var longest = 0;
    var match;
    var pattern = character === "~" ? /~+/g : /`+/g;
    var body = String(code || "");
    while ((match = pattern.exec(body))) {
      longest = Math.max(longest, match[0].length);
    }
    return character.repeat(Math.max(minimum, longest + 1, 3));
  }

  function normalizeMarkdownFenceInfo(value, fence) {
    var text = String(value || "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
    if (String(fence || "").charAt(0) === "`") text = text.replace(/`+/g, "");
    return text;
  }

  function getMarkdownFenceLanguage(info) {
    var match = String(info || "").match(/^([A-Za-z0-9_+#-]+)/);
    return match ? match[1] : "";
  }

  function parseMarkdownCodeLineHighlights(info) {
    var highlights = {};
    var match = String(info || "").match(/\{([\d,\s-]+)\}/);
    if (!match) return highlights;
    match[1].split(",").forEach(function (part) {
      var range = String(part || "").trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!range) return;
      var start = Math.max(1, Number(range[1]) || 0);
      var end = Math.max(start, Number(range[2]) || start);
      for (var line = start; line <= end && line < 10000; line += 1) {
        highlights[line] = true;
      }
    });
    return highlights;
  }

  function formatMarkdownCodeLineHighlights(highlights) {
    return Object.keys(highlights || {}).map(function (line) {
      return Number(line);
    }).filter(function (line) {
      return line > 0;
    }).sort(function (left, right) {
      return left - right;
    }).join(",");
  }

  function formatMarkdownCodeSpan(value) {
    var text = String(value || "").replace(/\r?\n/g, " ");
    var longest = 0;
    var match;
    var pattern = /`+/g;
    while ((match = pattern.exec(text))) {
      longest = Math.max(longest, match[0].length);
    }
    var fence = "`".repeat(longest + 1 || 1);
    var needsPadding = !text || /^ | $|^`|`$/.test(text);
    return fence + (needsPadding ? " " : "") + text + (needsPadding ? " " : "") + fence;
  }

  function normalizeFrontmatterFence(value) {
    return String(value || "---").trim() === "+++" ? "+++" : "---";
  }

  function normalizeFrontmatterRaw(value) {
    var fencePattern = /^(?:---|\+\+\+)\s*$/;
    return String(value || "")
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .filter(function (line) { return !fencePattern.test(line.trim()); })
      .join("\n")
      .replace(/[ \t]+$/gm, "")
      .replace(/^\n+|\n+$/g, "");
  }

  function normalizeCalloutKind(value) {
    return String(value || "NOTE").replace(/[^A-Za-z0-9_-]+/g, "").toUpperCase() || "NOTE";
  }

  function normalizeCalloutFold(value) {
    return String(value || "").trim().charAt(0) === "-" ? "-" : (String(value || "").trim().charAt(0) === "+" ? "+" : "");
  }

  function parseMarkdownCalloutHeader(value) {
    var match = String(value || "").match(/^\[!([A-Za-z0-9_-]+)\]([+-])?\s*(.*)$/);
    return {
      kind: normalizeCalloutKind(match ? match[1] : "NOTE"),
      fold: normalizeCalloutFold(match ? match[2] : ""),
      title: match ? match[3] : "",
    };
  }

  function normalizeCalloutTitle(value, kind) {
    return String(value || kind || "NOTE").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim() || normalizeCalloutKind(kind);
  }

  function getCalloutBodyMarkdown(callout, walk) {
    return Array.prototype.map.call(callout.childNodes, function (child) {
      if (child.nodeType === Node.ELEMENT_NODE && child.classList.contains("callout-title")) return "";
      if (child.nodeType === Node.ELEMENT_NODE && child.classList.contains("callout-body")) {
        return renderCalloutMarkdownChildren(child, walk);
      }
      if (child.nodeType === Node.ELEMENT_NODE && /^(P|DIV|SECTION)$/i.test(child.nodeName)) {
        return renderCalloutMarkdownChildren(child, walk);
      }
      return walk(child);
    }).map(cleanVisualText).filter(Boolean).join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  function renderCalloutMarkdownChildren(node, walk) {
    return Array.prototype.map.call(node.childNodes, walk).join("").replace(/\n{3,}/g, "\n\n").trim();
  }

  function getRenderedFootnoteBodyMarkdown(item, walk) {
    var body = item && item.querySelector ? item.querySelector(".footnote-body") : null;
    if (body && typeof walk === "function") {
      return renderFootnoteMarkdownChildren(body, walk);
    }
    if (body) {
      return normalizeDefinitionBody(htmlToMarkdown(body.innerHTML));
    }
    var clone = item && item.cloneNode ? item.cloneNode(true) : null;
    if (!clone) return "";
    Array.prototype.forEach.call(clone.querySelectorAll("a[href^=\"#fnref-\"]"), function (link) { link.remove(); });
    return normalizeDefinitionBody(clone.textContent);
  }

  function renderFootnoteMarkdownChildren(node, walk) {
    return Array.prototype.map.call(node.childNodes, walk).join("").replace(/\n{3,}/g, "\n\n").trim();
  }

  function encodeDataAttr(value) {
    try {
      return window.btoa(unescape(encodeURIComponent(String(value || ""))));
    } catch (_) {
      return "";
    }
  }

  function decodeDataAttr(value) {
    try {
      return decodeURIComponent(escape(window.atob(String(value || ""))));
    } catch (_) {
      return "";
    }
  }

  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(String(value || ""));
    return String(value || "").replace(/["\\]/g, "\\$&").replace(/[\r\n]/g, "");
  }

  function formatFootnoteDefinition(id, text) {
    var label = normalizeMarkdownLabel(id);
    var lines = normalizeDefinitionBody(text).split("\n");
    var first = lines.shift() || "";
    return "[^" + label + "]: " + first + lines.map(function (line) {
      return line ? "\n  " + line : "\n";
    }).join("");
  }

  function formatReferenceDefinition(id, href, title) {
    var label = normalizeMarkdownLabel(id);
    var destination = normalizeMarkdownDestination(href || "#") || "#";
    var cleanTitle = escapeMarkdownTitle(title || "");
    return "[" + label + "]: " + destination + (cleanTitle ? " \"" + cleanTitle + "\"" : "");
  }

  function appendPreservedMarkdownDefinitions(markdown, parse) {
    var result = String(markdown || "").replace(/\n+$/g, "");
    var existing = collectMarkdownDefinitions(result.split("\n"), 0);
    var referenceUses = collectMarkdownReferenceUses(result);
    var additions = [];
    var edits = state.referenceEdits || {};
    ((parse && parse.referenceDefinitions) || []).forEach(function (definition) {
      if (!definition || !definition.key || existing.references[definition.key]) return;
      if (Object.prototype.hasOwnProperty.call(edits, definition.key)) {
        if (!edits[definition.key] && referenceUses[definition.key]) additions.push(definition.raw);
        return;
      }
      additions.push(definition.raw);
    });
    Object.keys(edits).forEach(function (key) {
      var edit = edits[key];
      if (!edit || existing.references[key] || !referenceUses[key]) return;
      additions.push(edit.raw || formatReferenceDefinition(edit.id, edit.href, edit.title));
    });
    if (!additions.length) return result;
    return result + (result ? "\n\n" : "") + additions.join("\n");
  }

  function collectMarkdownReferenceUses(markdown) {
    var uses = {};
    var fence = "";
    var lines = String(markdown || "").split("\n");
    for (var index = 0; index < lines.length; index += 1) {
      var line = lines[index];
      var fenceStart = parseMarkdownFenceStart(line);
      if (fence) {
        if (isMarkdownFenceClose(line, fence)) fence = "";
        continue;
      }
      if (fenceStart) {
        fence = fenceStart.marker;
        continue;
      }
      var ref = parseMarkdownReferenceDefinition(line);
      if (ref) {
        if (!ref.title && index + 1 < lines.length && parseMarkdownReferenceTitleLine(lines[index + 1]) !== null) {
          index += 1;
        }
        continue;
      }
      if (/^\[\^[^\]]+]:/.test(line)) continue;
      collectMarkdownReferenceUsesFromLine(line, uses);
    }
    return uses;
  }

  function collectMarkdownReferenceUsesFromLine(line, uses) {
    var text = String(line || "");
    var cursor = 0;
    while (cursor < text.length) {
      var start = text.indexOf("[", cursor);
      if (start === -1) return;
      if (text.charAt(start - 1) === "!" || text.charAt(start - 1) === "[" || isEscapedMarkdownPosition(text, start)) {
        if (text.charAt(start - 1) === "!" && !isEscapedMarkdownPosition(text, start - 1)) {
          var imageUseEnd = collectMarkdownReferenceImageUse(text, start - 1, uses);
          if (imageUseEnd > start) {
            cursor = imageUseEnd;
            continue;
          }
        }
        cursor = start + 1;
        continue;
      }
      var labelEnd = findMarkdownLinkLabelEnd(text, start + 1);
      if (labelEnd === -1 || text.charAt(labelEnd + 1) === "]") {
        cursor = start + 1;
        continue;
      }
      var label = text.slice(start + 1, labelEnd);
      if (!label || label.charAt(0) === "^" || text.charAt(labelEnd + 1) === "(") {
        cursor = labelEnd + 1;
        continue;
      }
      if (text.charAt(labelEnd + 1) === "[") {
        var refEnd = findMarkdownReferenceLabelEnd(text, labelEnd + 2);
        if (refEnd !== -1) {
          var id = text.slice(labelEnd + 2, refEnd) || label;
          uses[normalizeMarkdownReferenceKey(id)] = true;
          cursor = refEnd + 1;
          continue;
        }
      } else {
        uses[normalizeMarkdownReferenceKey(label)] = true;
      }
      cursor = labelEnd + 1;
    }
  }

  function collectMarkdownReferenceImageUse(text, start, uses) {
    if (String(text || "").slice(start, start + 2) !== "![") return -1;
    var labelEnd = findMarkdownLinkLabelEnd(text, start + 2);
    if (labelEnd === -1 || text.charAt(labelEnd + 1) === "]") return -1;
    var alt = text.slice(start + 2, labelEnd);
    if (text.charAt(labelEnd + 1) === "(") return -1;
    if (text.charAt(labelEnd + 1) === "[") {
      var refEnd = findMarkdownReferenceLabelEnd(text, labelEnd + 2);
      if (refEnd !== -1) {
        uses[normalizeMarkdownReferenceKey(text.slice(labelEnd + 2, refEnd) || alt)] = true;
        return refEnd + 1;
      }
      return -1;
    }
    uses[normalizeMarkdownReferenceKey(alt)] = true;
    return labelEnd + 1;
  }

  function normalizeMarkdownReferenceKey(value) {
    return normalizeMarkdownLabel(value).toLowerCase();
  }

  function sanitizeUrl(url) {
    var clean = String(url || "").trim().replace(/&amp;/g, "&");
    // Reject URL control characters before checking allowed schemes.
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u001f\u007f\\]/.test(clean)) return "";
    if (/^(https?:|mailto:|tel:|#|\/|\.\/|\.\.\/|data:image\/)/i.test(clean)) return escapeAttr(clean);
    if (clean && !/^[a-z][a-z0-9+.-]*:/i.test(clean)) return escapeAttr(clean);
    return "";
  }

  function sanitizeExternalUrl(url) {
    var clean = String(url || "").trim().replace(/&amp;/g, "&");
    return isExternalLink(clean) ? clean : "";
  }

  function isExternalLink(url) {
    return /^(https?:|mailto:|tel:)/i.test(String(url || "").trim().replace(/&amp;/g, "&"));
  }

  function stripMarkdown(value) {
    return String(value || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[#>*_`~=[\]()-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function slugify(value) {
    var text = stripMarkdown(value).toLowerCase();
    var slug = "";
    var pendingDash = false;
    for (var i = 0; i < text.length; i += 1) {
      var character = text.charAt(i);
      var code = text.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
        var next = text.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          character += text.charAt(i + 1);
          i += 1;
        }
      }
      if (/[a-z0-9]/.test(character)) {
        if (pendingDash && slug) slug += "-";
        slug += character;
        pendingDash = false;
        continue;
      }
      if (/\s/.test(character)) {
        pendingDash = true;
        continue;
      }
      if (code > 127) {
        if (pendingDash && slug) slug += "-";
        slug += encodeSlugCharacter(character);
        pendingDash = false;
        continue;
      }
      pendingDash = true;
    }
    return slug.replace(/-+$/g, "") || "section";
  }

  function encodeSlugCharacter(character) {
    try {
      return encodeURIComponent(character).toLowerCase();
    } catch (_) {
      return "";
    }
  }

  function createUniqueSlug(value, counts) {
    var base = slugify(value);
    var seen = counts || {};
    var next = Number(seen[base] || 0) + 1;
    seen[base] = next;
    return next === 1 ? base : base + "-" + next;
  }

  function safeFileName(value) {
    return String(value || "document").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "-").toLowerCase();
  }
  // init() must run AFTER every top-level assignment in this IIFE: it renders
  // the welcome document, whose json fence immediately drives
  // highlightCodeBlocksInPreview through initialized module and loader state.
  init();
})();

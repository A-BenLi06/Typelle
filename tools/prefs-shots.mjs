import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const server = spawn("python", ["-m", "http.server", "4175", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));

const outDir = "C:/Users/ben_l/Documents/Coding/obsidian-uwp/docs/captures/prefs";
mkdirSync(outDir, { recursive: true });

const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9366", `--user-data-dir=${mkdtempSync(join(tmpdir(), "prefsshots-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "--window-size=1400,900", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9366/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://127.0.0.1:4175/index.html" });
await new Promise((r) => setTimeout(r, 3000));

const shot = async (name) => {
  const res = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, name), Buffer.from(res.result.data, "base64"));
  console.log("shot", name);
};

// open prefs via the status-bar gear
await send("Runtime.evaluate", { expression: `document.getElementById("ribbonSettingsBtn").click();` });
await new Promise((r) => setTimeout(r, 600));

const pages = ["markdown", "file", "editor", "images", "export", "appearance", "general"];
for (const page of pages) {
  await send("Runtime.evaluate", { expression: `
    document.querySelector('.prefs-nav-item[data-prefs="${page}"]').click();
  ` });
  await new Promise((r) => setTimeout(r, 350));
  await shot("prefs-" + page + ".png");
}

// also verify all nav pages exist and every control is present
const audit = await send("Runtime.evaluate", { expression: `
  JSON.stringify({
    navItems: Array.from(document.querySelectorAll(".prefs-nav-item")).map((n) => n.getAttribute("data-prefs")),
    controls: ["settingsAutosave","settingsSpellcheck","settingsTypewriter","settingsSourceLineNumbers","settingsCodeLineNumbers","settingsIndentSize","settingsAutoPairBrackets","settingsAutoPairMarkdown","settingsImageRefs","settingsInlineMath","settingsMathInline","settingsSyntaxSub","settingsSyntaxSup","settingsHighlight","settingsListMarker","settingsOrderedMarker","settingsFirstLineIndent","settingsThemeLight","settingsThemeDark","settingsThemeNewsprint","settingsThemePixyll","settingsFontSize","settingsLineWidth","settingsShowOutline","settingsShowInspector","settingsShowStatus","settingsAlwaysWordCount","settingsLf","settingsCrlf","settingsStrict","settingsHeadingStyle","settingsAutolink","settingsDiagrams","settingsGfmAlerts","settingsSmartyMode","settingsSmartQuotes","settingsSmartDashes","settingsUnicodePunct","settingsCodeWrap","settingsCodeShiftIndent","settingsCodeIndent","settingsDefaultCodeLang","settingsAutoLangWhen","settingsLatexDelims","settingsCodeBlockMath","settingsPhysicsPkg","settingsMathNumbering","settingsSpaces","settingsShowBr","settingsBreakExport","settingsLaunch","settingsOutlineCollapse","settingsDefaultExt","settingsAutosaveSwitch","settingsRecordHistory","settingsDropMd","settingsDropImport","settingsImgLocal","settingsImgNetwork","settingsImgDotSlash","settingsImgEscape","settingsExportDirMode","settingsExportReveal","settingsFontAuto","settingsFontCustom","settingsZoom","settingsCtrlWheelZoom","settingsReadingWpm","settingsShowToolbar","settingsDarkThemeToggle","settingsDarkTheme","settingsDebug","customShortcutsBtn","editorToolbar","enableMathBtn","zoomResetBtn","wpmResetBtn","draftResetBtn","recentClearPrefsBtn"].filter((id) => !document.getElementById(id))
  })
`, returnByValue: true });
console.log(audit.result.result.value);

proc.kill(); server.kill();
process.exit(0);

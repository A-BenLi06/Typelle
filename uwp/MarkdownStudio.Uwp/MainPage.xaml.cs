using System;
using System.Linq;
using System.Collections.Generic;
using System.Text;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using Windows.ApplicationModel.DataTransfer;
using Windows.Data.Json;
using Windows.Storage;
using Windows.Storage.AccessCache;
using Windows.Storage.Pickers;
using Windows.Storage.Provider;
using Windows.Security.Cryptography;
using Windows.System;
using Windows.UI;
using Windows.UI.Text;
using Windows.UI.ViewManagement;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Controls;
using Windows.UI.Xaml.Controls.Primitives;
using Windows.UI.Xaml.Automation;
using Windows.UI.Xaml.Input;
using Windows.UI.Xaml.Media;
using Windows.UI.Xaml.Navigation;

namespace MarkdownStudio.Uwp
{
    public sealed partial class MainPage : Page
    {
        private const int EditorReadinessAttempts = 20;
        private const int EditorReadinessDelayMs = 150;
        private const string EditorReadinessScript =
            @"(function () {
                var missing = [];
                function require(name, condition) {
                    if (!condition) missing.push(name);
                }
                var input = document.getElementById('markdownInput');
                var preview = document.getElementById('preview');
                require('app shell', !!document.querySelector('.app-shell'));
                require('markdown input', !!input);
                require('preview article', !!preview);
                require('preview content', !!preview && (preview.children.length > 0 || preview.textContent.length > 0));
                require('UWP bridge receive', !!window.MarkdownStudioUwp && typeof window.MarkdownStudioUwp.receive === 'function');
                require('UWP bridge openFromNative', !!window.MarkdownStudioUwp && typeof window.MarkdownStudioUwp.openFromNative === 'function');
                require('UWP bridge ready check', !!window.MarkdownStudioUwp && typeof window.MarkdownStudioUwp.bridgeReadyCheck === 'function');
                require('test surface', !!window.__MarkdownStudioTest && typeof window.__MarkdownStudioTest.syncPreview === 'function');
                return JSON.stringify({ ok: missing.length === 0, missing: missing });
            }())";
        private const string EditorBridgeReadinessScript =
            @"(function () {
                var id = 'uwp-bridge-ready-' + Date.now() + '-' + Math.floor(Math.random() * 100000);
                window.__MarkdownStudioBridgeReady = { id: id, ok: false, pending: true, error: '' };
                if (!window.MarkdownStudioUwp || typeof window.MarkdownStudioUwp.bridgeReadyCheck !== 'function') {
                    window.__MarkdownStudioBridgeReady.pending = false;
                    window.__MarkdownStudioBridgeReady.error = 'bridgeReadyCheck is missing';
                    return id;
                }
                window.MarkdownStudioUwp.bridgeReadyCheck().then(function (ready) {
                    if (!window.__MarkdownStudioBridgeReady || window.__MarkdownStudioBridgeReady.id !== id) return;
                    window.__MarkdownStudioBridgeReady.pending = false;
                    window.__MarkdownStudioBridgeReady.ok = !!ready;
                    window.__MarkdownStudioBridgeReady.error = ready ? '' : 'native bridge returned not ready';
                }, function (error) {
                    if (!window.__MarkdownStudioBridgeReady || window.__MarkdownStudioBridgeReady.id !== id) return;
                    window.__MarkdownStudioBridgeReady.pending = false;
                    window.__MarkdownStudioBridgeReady.ok = false;
                    window.__MarkdownStudioBridgeReady.error = error && error.message ? error.message : String(error);
                });
                return id;
            }())";
        private const string EditorBridgeReadinessResultScript =
            @"(function () {
                var result = window.__MarkdownStudioBridgeReady || {};
                return JSON.stringify({
                    id: result.id || '',
                    ok: !!result.ok,
                    pending: !!result.pending,
                    error: result.error || ''
                });
            }())";
        private const string EditorSuspendSaveScript =
            @"(function () {
                if (!window.MarkdownStudioUwp || typeof window.MarkdownStudioUwp.saveForSuspension !== 'function') {
                    return JSON.stringify({ saved: false, error: 'saveForSuspension is unavailable' });
                }
                return window.MarkdownStudioUwp.saveForSuspension();
            }())";
        private const string EditorPrintScript =
            @"(function () {
                try {
                    if (typeof window.print !== 'function') {
                        return JSON.stringify({ started: false, error: 'window.print is unavailable' });
                    }

                    window.print();
                    return JSON.stringify({ started: true });
                } catch (error) {
                    return JSON.stringify({
                        started: false,
                        error: error && error.message ? error.message : String(error)
                    });
                }
            }())";

        private StorageFile currentMarkdownFile;
        private string currentMarkdownToken = string.Empty;
        private int fileBindingGeneration;
        private sealed class DocumentOpenRequest
        {
            public StorageFile File;
            public string Token;
            public TaskCompletionSource<bool> Completion = new TaskCompletionSource<bool>();
        }
        private readonly Dictionary<string, DocumentOpenRequest> documentOpenRequests = new Dictionary<string, DocumentOpenRequest>();
        private StorageFile pendingActivatedFile;
        private App.PendingSharedDocument pendingSharedDocument;
        private string pendingShareTitle;
        private string pendingShareMarkdown;
        private string pendingShareText;
        private string pendingShareHtml;
        private bool editorReady;
        private bool nativeShellReady;
        private string nativeDocumentTitle = string.Empty;
        private readonly Dictionary<string, List<MenuFlyoutItem>> nativeMenuItems = new Dictionary<string, List<MenuFlyoutItem>>();
        private readonly Dictionary<string, Button> nativeMenuButtons = new Dictionary<string, Button>();
        private readonly Dictionary<string, MenuFlyout> nativeMenuFlyouts = new Dictionary<string, MenuFlyout>();
        private readonly Dictionary<string, MenuFlyoutSubItem> nativeCompactGroups = new Dictionary<string, MenuFlyoutSubItem>();
        private readonly Dictionary<string, ButtonBase> nativeActionButtons = new Dictionary<string, ButtonBase>();
        private readonly Dictionary<string, ButtonBase> nativeStatusActionButtons = new Dictionary<string, ButtonBase>();
        private readonly Dictionary<string, Button> nativeModeButtons = new Dictionary<string, Button>();
        private MenuFlyout compactMenu;
        private MenuFlyout activeNativeMenu;
        private string nativeContextMenuId;
        private bool openingNativeMenu;
        private JsonArray nativeShellShortcuts = new JsonArray();
        private ElementTheme? lastMenuFlyoutTheme;
        private Style cachedMenuFlyoutPresenterStyle;
        private readonly SemaphoreSlim nativeDialogGate = new SemaphoreSlim(1, 1);
        private readonly SemaphoreSlim preferenceChanges = new SemaphoreSlim(1, 1);
        private int preferencesSession;
        private bool preferencesOpen;
        private bool preferencesClosing;
        private bool lastStatusShowWordCount = true;
        private Color activeAccentColor = ColorFromRgb(0x41, 0x83, 0xc4);
        private Color activeAccentInkColor = ColorFromRgb(0xff, 0xff, 0xff);
        private SolidColorBrush activeInkBrush = new SolidColorBrush(ColorFromRgb(0x33, 0x33, 0x33));
        private SolidColorBrush activeMutedBrush = new SolidColorBrush(ColorFromRgb(0x77, 0x77, 0x77));
#if DEBUG
        private bool runDebugFileSelfTestOnReady;
        private bool runDebugImageSelfTestOnReady;
#endif

        public MainPage()
        {
            InitializeComponent();
            ApplyInitialOverlayTheme();
#if DEBUG
            NativeDebugHarness.Attach(EditorWebView);
#endif
            EditorWebView.ScriptNotify += OnEditorScriptNotify;
            EditorWebView.NavigationStarting += OnEditorNavigationStarting;
            EditorWebView.NavigationCompleted += OnEditorNavigationCompleted;
            DataTransferManager.GetForCurrentView().DataRequested += OnShareDataRequested;
        }

        protected override void OnNavigatedTo(NavigationEventArgs e)
        {
            pendingActivatedFile = e.Parameter as StorageFile ?? App.TakePendingActivatedFile();
            pendingSharedDocument = e.Parameter as App.PendingSharedDocument ?? App.TakePendingSharedDocument();
#if DEBUG
            var launchArguments = e.Parameter as string;
            runDebugFileSelfTestOnReady = !string.IsNullOrWhiteSpace(launchArguments) &&
                launchArguments.IndexOf("debug-file-self-test", StringComparison.OrdinalIgnoreCase) >= 0;
            runDebugImageSelfTestOnReady = !string.IsNullOrWhiteSpace(launchArguments) &&
                launchArguments.IndexOf("debug-image-self-test", StringComparison.OrdinalIgnoreCase) >= 0;
#endif
            EditorWebView.Navigate(BuildEditorUri());
        }

        // PIT-012: ms-appx-web responses get pinned by the WebView cache, so the
        // unversioned index.html URL can serve stale assets across deploys.
        // deploy-www.py writes www/version.txt with the current stamp; threading
        // it into the query forces a fresh HTML (and thus fresh stamped assets).
        private static System.Uri BuildEditorUri()
        {
            var token = ReadVersionToken();
            if (token.Length == 0)
            {
                return new System.Uri("ms-appx-web:///www/index.html");
            }
            return new System.Uri("ms-appx-web:///www/index.html?v=" + token);
        }

        private static string ReadVersionToken()
        {
            try
            {
                var path = System.IO.Path.Combine(
                    Windows.ApplicationModel.Package.Current.InstalledLocation.Path,
                    "www",
                    "version.txt");
                if (!System.IO.File.Exists(path))
                {
                    return "";
                }
                var token = System.IO.File.ReadAllText(path).Trim();
                foreach (var ch in token)
                {
                    if (!char.IsLetterOrDigit(ch) && ch != '-' && ch != '_')
                    {
                        return "";
                    }
                }
                return token;
            }
            catch
            {
                return "";
            }
        }

        internal async void OpenActivatedFile(StorageFile file)
        {
            pendingActivatedFile = file;
            if (editorReady)
            {
                var error = await LoadActivatedFileAsync();
                if (!string.IsNullOrEmpty(error))
                {
                    ShowStatus(error);
                }
            }
        }

        internal async void OpenSharedDocument(App.PendingSharedDocument document)
        {
            pendingSharedDocument = document;
            if (editorReady)
            {
                var error = await LoadSharedDocumentAsync();
                if (!string.IsNullOrEmpty(error))
                {
                    ShowStatus(error);
                }
            }
        }

        internal async Task<bool> PersistEditorStateForSuspensionAsync()
        {
            if (!editorReady)
            {
                return false;
            }

            await CommitNativeTitleAsync();
            var response = await EditorWebView.InvokeScriptAsync("eval", new[] { EditorSuspendSaveScript });
            JsonObject result;
            return JsonObject.TryParse(response, out result) && GetBoolean(result, "saved");
        }

        private void OnEditorNavigationStarting(WebView sender, WebViewNavigationStartingEventArgs args)
        {
            foreach (var request in documentOpenRequests.Values.ToArray()) request.Completion.TrySetResult(false);
            documentOpenRequests.Clear();
            fileBindingGeneration += 1;
            currentMarkdownFile = null;
            currentMarkdownToken = string.Empty;
            editorReady = false;
            ResetNativeShell();
            SetStatusOverlay(true, true);
            StatusText.Text = "Opening " + (args.Uri == null ? "editor" : args.Uri.ToString());
        }

        private async void OnEditorNavigationCompleted(WebView sender, WebViewNavigationCompletedEventArgs args)
        {
            editorReady = false;
            SetStatusOverlay(true, true);

            if (!args.IsSuccess)
            {
                SetStatusOverlay(true, false);
                StatusText.Text = "WebView navigation failed: " + args.WebErrorStatus;
                return;
            }

            var readinessError = await WaitForEditorReadyAsync();
            if (!string.IsNullOrEmpty(readinessError))
            {
                SetStatusOverlay(true, false);
                StatusText.Text = "WebView content did not initialize: " + readinessError;
                return;
            }

            editorReady = true;
            await InitializeNativeShellAsync();
            SetStatusOverlay(false, false);
            var activationError = await LoadActivatedFileAsync();
            if (!string.IsNullOrEmpty(activationError))
            {
                ShowStatus(activationError);
                return;
            }

            var sharedDocumentError = await LoadSharedDocumentAsync();
            if (!string.IsNullOrEmpty(sharedDocumentError))
            {
                ShowStatus(sharedDocumentError);
                return;
            }

#if DEBUG
            if (runDebugImageSelfTestOnReady)
            {
                runDebugImageSelfTestOnReady = false;
                await WriteDebugImageSelfTestResultAsync();
            }
            if (runDebugFileSelfTestOnReady)
            {
                runDebugFileSelfTestOnReady = false;
                try
                {
                    var result = await DebugRunFileSelfTestAsync(null);
                    ShowStatus(GetBoolean(result, "ok")
                        ? "UWP file self-test passed: " + GetString(result, "fileName")
                        : "UWP file self-test failed: " + result.Stringify());
                }
                catch (Exception ex)
                {
                    ShowStatus("UWP file self-test failed: " + ex.Message);
                }
            }
#endif
        }

        private async void OnEditorScriptNotify(object sender, NotifyEventArgs e)
        {
            var id = string.Empty;

            try
            {
                JsonObject request;

                if (!JsonObject.TryParse(e.Value, out request))
                {
                    SetStatusOverlay(true, false);
                    StatusText.Text = "Native bridge received invalid JSON from WebView.";
                    return;
                }

                id = GetString(request, "id");
                var action = GetString(request, "action");
                var payload = GetObject(request, "payload");
                JsonObject responsePayload;

                switch (action)
                {
                    case "bridgeReadyCheck":
                        responsePayload = CreateReadyResponse();
                        break;
                    case "updateNativeShell":
                        ApplyNativeShellState(payload);
                        responsePayload = CreateReadyResponse();
                        break;
                    case "focusNativeMenu":
                        if (nativeShellReady && NativeShell.IsHitTestVisible)
                        {
                            var target = CompactMenuButton.Visibility == Visibility.Visible
                                ? CompactMenuButton : nativeMenuButtons.Values.FirstOrDefault();
                            if (target != null) target.Focus(FocusState.Keyboard);
                        }
                        responsePayload = CreateReadyResponse();
                        break;
                    case "showNativePreferences":
                        responsePayload = new JsonObject { ["shown"] = JsonValue.CreateBooleanValue(ShowNativePreferences(payload)) };
                        break;
                    case "refreshNativePreferences":
                        await RefreshNativePreferencesAsync();
                        responsePayload = CreateReadyResponse();
                        break;
                    case "setNativePreferencesCompanion":
                        await SetNativePreferencesCompanionAsync(GetBoolean(payload, "visible"));
                        responsePayload = CreateReadyResponse();
                        break;
                    case "openMarkdown":
                        responsePayload = await OpenMarkdownAsync();
                        break;
                    case "openRecentMarkdown":
                        responsePayload = await OpenRecentMarkdownAsync(GetString(payload, "token"));
                        break;
                    case "reloadCurrentMarkdown":
                        responsePayload = await ReloadCurrentMarkdownAsync();
                        break;
                    case "removeRecentMarkdown":
                        responsePayload = RemoveRecentMarkdown(GetString(payload, "token"));
                        break;
                    case "clearRecentMarkdown":
                        responsePayload = ClearRecentMarkdown();
                        break;
                    case "clearCurrentFile":
                        fileBindingGeneration += 1;
                        currentMarkdownFile = null;
                        currentMarkdownToken = string.Empty;
                        responsePayload = new JsonObject
                        {
                            ["cleared"] = JsonValue.CreateBooleanValue(true)
                        };
                        break;
                    case "completeDocumentOpen":
                        responsePayload = CompleteDocumentOpen(GetString(payload, "requestId"), GetBoolean(payload, "accepted"));
                        break;
                    case "readDocumentOpen":
                        responsePayload = await ReadDocumentOpenAsync(GetString(payload, "requestId"));
                        break;
                    case "bindMarkdownFile":
                        responsePayload = await BindMarkdownFileAsync(GetString(payload, "token"), GetBoolean(payload, "accepted"));
                        break;
                    case "setWindowTitle":
                        responsePayload = SetWindowTitle(GetString(payload, "title"));
                        break;
                    case "setTitleBarTheme":
                        responsePayload = SetTitleBarTheme(payload);
                        break;
                    case "showNativeDialog":
                        responsePayload = await ShowNativeDialogAsync(payload);
                        break;
                    case "showNativeContextMenu":
                        responsePayload = ShowNativeContextMenu(payload);
                        break;
                    case "revealCurrentFile":
                        responsePayload = await RevealCurrentFileAsync();
                        break;
                    case "getCurrentFilePath":
                        responsePayload = GetCurrentFilePath();
                        break;
                    case "authorizeDocumentImages":
                        responsePayload = await AuthorizeDocumentImagesAsync(GetString(payload, "token"));
                        break;
                    case "resolveDocumentImages":
                        responsePayload = await ResolveDocumentImagesAsync(GetString(payload, "token"), payload.GetNamedArray("sources", new JsonArray()));
                        break;
                    case "storeDocumentImage":
                        responsePayload = await StoreDocumentImageAsync(GetString(payload, "token"), GetString(payload, "fileName"), GetString(payload, "dataUrl"));
                        break;
                    case "openBackup":
                        responsePayload = await OpenTextAsync(
                            "ZenMD UWP backup",
                            new[] { ".json" },
                            "backup");
                        break;
                    case "saveBackup":
                        responsePayload = await SaveTextAsync(
                            GetString(payload, "title"),
                            GetString(payload, "backup"),
                            ".json",
                            "ZenMD UWP backup",
                            new[] { ".json" });
                        break;
                    case "saveMarkdown":
                        responsePayload = await SaveMarkdownAsync(
                            GetString(payload, "title"),
                            GetString(payload, "markdown"),
                            false, ".md", GetString(payload, "token"));
                        break;
                    case "saveMarkdownAs":
                        responsePayload = await SaveMarkdownAsync(
                            GetString(payload, "title"),
                            GetString(payload, "markdown"),
                            true,
                            GetString(payload, "ext"));
                        break;
                    case "saveHtml":
                        responsePayload = await SaveTextAsync(
                            GetString(payload, "title"),
                            GetString(payload, "html"),
                            ".html",
                            "HTML document",
                            new[] { ".html", ".htm" },
                            GetBoolean(payload, "inDocs"));
                        break;
                    case "saveExport":
                        responsePayload = await SaveTextAsync(
                            GetString(payload, "title"),
                            GetString(payload, "text"),
                            GetString(payload, "ext"),
                            GetString(payload, "label"),
                            new[] { GetString(payload, "ext") },
                            GetBoolean(payload, "inDocs"));
                        break;
                    case "revealLastExport":
                        responsePayload = await RevealLastExportAsync();
                        break;
                    case "getOsTheme":
                        responsePayload = GetOsTheme();
                        break;
                    case "savePlainText":
                        responsePayload = await SaveTextAsync(
                            GetString(payload, "title"),
                            GetString(payload, "text"),
                            ".txt",
                            "Plain text document",
                            new[] { ".txt" },
                            GetBoolean(payload, "inDocs"));
                        break;
                    case "copyText":
                        responsePayload = CopyTextToClipboard(GetString(payload, "text"));
                        break;
                    case "getClipboardText":
                        responsePayload = await GetClipboardTextAsync();
                        break;
                    case "copyHtml":
                        responsePayload = CopyHtmlToClipboard(
                            GetString(payload, "html"),
                            GetString(payload, "text"));
                        break;
                    case "shareDocument":
                        responsePayload = ShareDocument(
                            GetString(payload, "title"),
                            GetString(payload, "markdown"),
                            GetString(payload, "text"),
                            GetString(payload, "html"));
                        break;
                    case "openExternalLink":
                        responsePayload = await OpenExternalLinkAsync(GetString(payload, "uri"));
                        break;
                    case "printDocument":
                        responsePayload = await PrintDocumentAsync();
                        break;
                    case "toggleFullScreen":
                        responsePayload = ToggleFullScreen();
                        break;
#if DEBUG
                    case "debugRunFileSelfTest":
                        responsePayload = await DebugRunFileSelfTestAsync(GetString(payload, "markdown"));
                        break;
                    case "debugRunImageSelfTest":
                        responsePayload = await DebugRunImageSelfTestAsync();
                        break;
#endif
                    default:
                        await SendBridgeResponseAsync(id, false, null, "Unknown native action: " + action);
                        return;
                }

                await SendBridgeResponseAsync(id, true, responsePayload, null);
            }
            catch (Exception ex)
            {
                if (string.IsNullOrEmpty(id))
                {
                    SetStatusOverlay(true, false);
                    StatusText.Text = "Native bridge failed before a response id was available: " + ex.Message;
                    return;
                }

                try
                {
                    await SendBridgeResponseAsync(id, false, null, ex.Message);
                }
                catch (Exception responseEx)
                {
                    SetStatusOverlay(true, false);
                    StatusText.Text = "Native bridge response failed: " + responseEx.Message;
                }
            }
        }

        private void ApplyInitialOverlayTheme()
        {
            var dark = Application.Current.RequestedTheme == ApplicationTheme.Dark;
            try
            {
                var uiSettings = new UISettings();
                var bgColor = uiSettings.GetColorValue(UIColorType.Background);
                dark = (bgColor.R + bgColor.G + bgColor.B) < 384;
            }
            catch (Exception)
            {
                // Fall back to Application.RequestedTheme when UISettings is unavailable.
            }

            StatusOverlay.Background = new SolidColorBrush(dark ? ColorFromRgb(0x1e, 0x1e, 0x1e) : ColorFromRgb(0xff, 0xff, 0xff));
            StatusTitle.Foreground = new SolidColorBrush(dark ? ColorFromRgb(0xda, 0xda, 0xda) : ColorFromRgb(0x23, 0x28, 0x27));
            StatusText.Foreground = new SolidColorBrush(dark ? ColorFromRgb(0x99, 0x99, 0x99) : ColorFromRgb(0x68, 0x73, 0x6f));
            StatusSpinner.Foreground = new SolidColorBrush(dark ? ColorFromRgb(0x4e, 0x9a, 0xcf) : ColorFromRgb(0x41, 0x83, 0xc4));
            ApplyTitleBarPalette(dark, null);
        }

        private void ResetNativeShell()
        {
            nativeShellReady = false;
            nativeContextMenuId = null;
            ResetNativePreferences();
            if (activeNativeMenu != null) activeNativeMenu.Hide();
            activeNativeMenu = null;
            NativeShell.Visibility = Visibility.Collapsed;
            NativeStatusBar.Visibility = Visibility.Collapsed;
            NativeMenus.Children.Clear();
            NativeQuickActions.Children.Clear();
            NativeStatusActions.Children.Clear();
            NativeModeSwitch.Children.Clear();
            nativeMenuItems.Clear();
            nativeMenuButtons.Clear();
            nativeMenuFlyouts.Clear();
            nativeCompactGroups.Clear();
            nativeActionButtons.Clear();
            nativeStatusActionButtons.Clear();
            nativeModeButtons.Clear();
            compactMenu = null;
            lastMenuFlyoutTheme = null;
            cachedMenuFlyoutPresenterStyle = null;
        }

        private async Task<string> InvokeEditorShellAsync(string method, params string[] arguments)
        {
            var values = new JsonArray();
            foreach (var argument in arguments) values.Add(JsonValue.CreateStringValue(argument ?? string.Empty));
            return await EditorWebView.InvokeScriptAsync("eval", new[] {
                "window.MarkdownStudioUwp." + method + ".apply(window.MarkdownStudioUwp," + values.Stringify() + ")"
            });
        }

        private async Task InitializeNativeShellAsync()
        {
            try
            {
                ApplyNativeShellState(JsonObject.Parse(await InvokeEditorShellAsync("getShellState")));
                if (await InvokeEditorShellAsync("setShellEnabled", "true", "true", "true") != "true") return;
                nativeShellReady = true;
                NativeShell.Visibility = Visibility.Visible;
                UpdateNativeShellLayout();
                UpdateNativeStatusBarLayout();
            }
            catch (Exception ex)
            {
                // A failed capability handshake leaves the usable web shell in place.
                ResetNativeShell();
                System.Diagnostics.Debug.WriteLine("Native shell initialization: " + ex.Message);
                try { await InvokeEditorShellAsync("setShellEnabled", "false"); }
                catch (Exception) { }
            }
        }

        private bool ShowNativePreferences(JsonObject model)
        {
            if (!nativeShellReady || preferencesOpen || model.GetNamedNumber("version", 0) != 1) return false;
            NativePreferences.Open(model);
            if (activeNativeMenu != null) activeNativeMenu.Hide();
            preferencesSession++;
            preferencesOpen = true;
            NativePreferences.Visibility = Visibility.Visible;
            EditorWorkspace.Visibility = Visibility.Collapsed;
            NativePreferences.FocusSearch();
            return true;
        }

        private void ResetNativePreferences()
        {
            preferencesSession++;
            preferencesOpen = false;
            preferencesClosing = false;
            EditorWorkspace.Visibility = Visibility.Visible;
            NativePreferences.Visibility = Visibility.Collapsed;
        }

        private async Task SetNativePreferencesCompanionAsync(bool visible)
        {
            if (!preferencesOpen || preferencesClosing) return;
            if (visible)
            {
                EditorWorkspace.Visibility = Visibility.Visible;
                NativePreferences.Visibility = Visibility.Collapsed;
                EditorWebView.Focus(FocusState.Programmatic);
                await InvokeEditorShellAsync("focusPreferencesCompanion");
                return;
            }
            var session = preferencesSession;
            NativePreferences.Visibility = Visibility.Visible;
            EditorWorkspace.Visibility = Visibility.Collapsed;
            NativePreferences.FocusLastControl();
            var model = await InvokeEditorShellAsync("getPreferencesState");
            if (session == preferencesSession) ApplyPreferencesModel(model);
        }

        private async Task RefreshNativePreferencesAsync()
        {
            if (!preferencesOpen || preferencesClosing) return;
            var session = preferencesSession;
            await preferenceChanges.WaitAsync();
            try
            {
                if (session != preferencesSession || preferencesClosing) return;
                var model = await InvokeEditorShellAsync("getPreferencesState");
                if (session == preferencesSession && !preferencesClosing) ApplyPreferencesModel(model);
            }
            finally { preferenceChanges.Release(); }
        }

        private void ApplyPreferencesModel(string value)
        {
            JsonObject model;
            if (JsonObject.TryParse(value, out model)) NativePreferences.ApplyModel(model);
        }

        private async void OnNativePreferenceChanged(object sender, PreferenceChangeEventArgs e)
        {
            if (!preferencesOpen || preferencesClosing) return;
            var session = preferencesSession;
            await preferenceChanges.WaitAsync();
            try
            {
                if (session != preferencesSession) return;
                var model = await InvokeEditorShellAsync("changePreference", e.Id, e.Value);
                if (model == "false") model = await InvokeEditorShellAsync("getPreferencesState");
                if (session == preferencesSession) ApplyPreferencesModel(model);
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Native preference: " + ex.Message); }
            finally { preferenceChanges.Release(); }
        }

        private async void OnNativePreferencesClose(object sender, EventArgs e)
        {
            if (!preferencesOpen || preferencesClosing) return;
            var session = preferencesSession;
            preferencesClosing = true;
            await preferenceChanges.WaitAsync();
            try
            {
                if (session != preferencesSession) return;
                ResetNativePreferences();
                EditorWebView.Focus(FocusState.Programmatic);
                await InvokeEditorShellAsync("closePreferences");
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Close native preferences: " + ex.Message); }
            finally { preferenceChanges.Release(); }
        }

        private Style GetMenuFlyoutPresenterStyle(ElementTheme theme)
        {
            if (cachedMenuFlyoutPresenterStyle != null && lastMenuFlyoutTheme == theme)
            {
                return cachedMenuFlyoutPresenterStyle;
            }
            var style = new Style(typeof(MenuFlyoutPresenter));
            style.Setters.Add(new Setter(FrameworkElement.RequestedThemeProperty, theme));
            cachedMenuFlyoutPresenterStyle = style;
            lastMenuFlyoutTheme = theme;
            return style;
        }

        private void ApplyNativeShellState(JsonObject model)
        {
            if (model.GetNamedNumber("version", 0) != 1) throw new InvalidOperationException("Unsupported native shell contract.");
            var groups = model.GetNamedArray("menus");
            var actions = model.GetNamedArray("actions");
            nativeShellShortcuts = model.GetNamedArray("shortcuts", new JsonArray());
            var dark = GetBoolean(model, "dark");
            var theme = dark ? ElementTheme.Dark : ElementTheme.Light;
            var language = GetString(model, "language");
            NativeShell.RequestedTheme = theme;
            NativeShell.Language = language;
            NativeStatusBar.RequestedTheme = theme;
            NativeStatusBar.Language = language;
            if (compactMenu == null)
            {
                compactMenu = new MenuFlyout();
                TrackNativeFlyout(compactMenu);
                foreach (var value in groups)
                {
                    var group = value.GetObject();
                    var id = GetString(group, "id");
                    var button = new Button {
                        Tag = id, Padding = new Thickness(10, 6, 10, 6), FontSize = 13, BorderThickness = new Thickness(0),
                        Background = new SolidColorBrush(Colors.Transparent)
                    };
                    AutomationProperties.SetAutomationId(button, "NativeMenu-" + id);
                    button.Click += OnNativeMenuClick;
                    button.KeyDown += OnNativeMenuKeyDown;
                    NativeMenus.Children.Add(button);
                    nativeMenuButtons.Add(id, button);
                    var flyout = new MenuFlyout();
                    TrackNativeFlyout(flyout);
                    nativeMenuFlyouts.Add(id, flyout);
                    var compactGroup = new MenuFlyoutSubItem();
                    nativeCompactGroups.Add(id, compactGroup);
                    compactMenu.Items.Add(compactGroup);
                    foreach (var itemValue in group.GetNamedArray("items"))
                    {
                        var item = itemValue.GetObject();
                        flyout.Items.Add(CreateNativeMenuItem(item, id));
                        compactGroup.Items.Add(CreateNativeMenuItem(item, null));
                    }
                }
                foreach (var value in actions)
                {
                    var item = value.GetObject();
                    var id = GetString(item, "id");
                    ButtonBase button = (item.ContainsKey("checked") && id != "command:toggleTheme")
                        ? (ButtonBase)new ToggleButton() : new Button();
                    button.Tag = id;
                    button.Padding = new Thickness(8, 6, 8, 6);
                    button.BorderThickness = new Thickness(0);
                    button.Background = new SolidColorBrush(Colors.Transparent);
                    button.Content = new FontIcon { Glyph = GetString(item, "icon"), FontSize = 14 };
                    AutomationProperties.SetAutomationId(button, "NativeAction-" + id);
                    button.Click += OnNativeCommandClick;
                    NativeQuickActions.Children.Add(button);
                    nativeActionButtons.Add(id, button);
                }
            }

            var enabled = GetBoolean(model, "enabled");
            if (!enabled && activeNativeMenu != null) activeNativeMenu.Hide();
            CompactMenuButton.IsEnabled = enabled;
            NativeDocumentTitle.IsEnabled = enabled;
            nativeDocumentTitle = GetString(model, "title");
            if (NativeDocumentTitle.FocusState == FocusState.Unfocused && NativeDocumentTitle.Text != nativeDocumentTitle)
                NativeDocumentTitle.Text = nativeDocumentTitle;
            var dirty = GetBoolean(model, "dirty");
            NativeDirtyBadge.Visibility = dirty ? Visibility.Visible : Visibility.Collapsed;
            var dirtyLabel = GetString(model, "dirtyLabel");
            AutomationProperties.SetName(NativeDirtyBadge, dirtyLabel);
            ToolTipService.SetToolTip(NativeDirtyBadge, dirtyLabel);
            AutomationProperties.SetName(NativeDocumentTitle, GetString(model, "titleLabel"));
            AutomationProperties.SetName(CompactMenuButton, GetString(model, "menuLabel"));
            ToolTipService.SetToolTip(CompactMenuButton, GetString(model, "menuLabel"));

            foreach (var value in groups)
            {
                var group = value.GetObject();
                var id = GetString(group, "id");
                var label = GetString(group, "label");
                nativeMenuButtons[id].Content = label;
                nativeMenuButtons[id].IsEnabled = enabled;
                nativeCompactGroups[id].Text = label;
                foreach (var itemValue in group.GetNamedArray("items"))
                {
                    var item = itemValue.GetObject();
                    if (GetBoolean(item, "separator")) continue;
                    foreach (var control in nativeMenuItems[GetString(item, "id")])
                    {
                        control.Text = NativeMenuText(item);
                        control.IsEnabled = GetBoolean(item, "enabled");
                        var toggle = control as ToggleMenuFlyoutItem;
                        if (toggle != null) toggle.IsChecked = GetBoolean(item, "checked");
                    }
                }
            }
            foreach (var value in actions)
            {
                var item = value.GetObject();
                var button = nativeActionButtons[GetString(item, "id")];
                button.IsEnabled = GetBoolean(item, "enabled");
                var glyph = GetString(item, "icon");
                var icon = button.Content as FontIcon;
                if (icon != null && glyph.Length > 0 && icon.Glyph != glyph) icon.Glyph = glyph;
                var toggle = button as ToggleButton;
                if (toggle != null) toggle.IsChecked = GetBoolean(item, "checked");
                AutomationProperties.SetName(button, GetString(item, "label"));
                ToolTipService.SetToolTip(button, NativeMenuText(item));
            }
            var presenterStyle = GetMenuFlyoutPresenterStyle(theme);
            compactMenu.MenuFlyoutPresenterStyle = presenterStyle;
            foreach (var flyout in nativeMenuFlyouts.Values) flyout.MenuFlyoutPresenterStyle = presenterStyle;
            UpdateNativeStatusBar(GetObject(model, "status"));
            ApplyNativePalette(dark, GetObject(model, "palette"));
            UpdateNativeShellLayout();
            UpdateNativeStatusBarLayout();
        }

        private void UpdateNativeStatusBar(JsonObject status)
        {
            if (status == null || !status.ContainsKey("visible"))
            {
                NativeStatusBar.Visibility = Visibility.Collapsed;
                return;
            }
            var visible = GetBoolean(status, "visible");
            NativeStatusBar.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
            var statusActions = status.GetNamedArray("actions", new JsonArray());
            var statusModes = status.GetNamedArray("modes", new JsonArray());
            if (nativeStatusActionButtons.Count == 0 && statusActions.Count > 0)
            {
                foreach (var value in statusActions)
                {
                    var item = value.GetObject();
                    var id = GetString(item, "id");
                    ButtonBase button = item.ContainsKey("checked") ? (ButtonBase)new ToggleButton() : new Button();
                    button.Tag = id;
                    button.Padding = new Thickness(7, 4, 7, 4);
                    button.Margin = new Thickness(0, 0, 2, 0);
                    button.BorderThickness = new Thickness(0);
                    button.Background = new SolidColorBrush(Colors.Transparent);
                    button.Content = new FontIcon { Glyph = GetString(item, "icon"), FontSize = 13 };
                    AutomationProperties.SetAutomationId(button, "NativeStatus-" + id);
                    button.Click += OnNativeCommandClick;
                    NativeStatusActions.Children.Add(button);
                    nativeStatusActionButtons.Add(id, button);
                }
            }
            if (nativeModeButtons.Count == 0 && statusModes.Count > 0)
            {
                for (var modeIdx = 0; modeIdx < statusModes.Count; modeIdx++)
                {
                    var item = statusModes[modeIdx].GetObject();
                    var id = GetString(item, "id");
                    var mode = GetString(item, "mode");
                    var button = new Button
                    {
                        Tag = id,
                        MinWidth = 44,
                        Padding = new Thickness(9, 3, 9, 3),
                        Margin = modeIdx < statusModes.Count - 1 ? new Thickness(0, 0, 2, 0) : new Thickness(0),
                        FontSize = 12,
                        BorderThickness = new Thickness(0),
                        BorderBrush = new SolidColorBrush(Colors.Transparent),
                        Background = new SolidColorBrush(Colors.Transparent)
                    };
                    AutomationProperties.SetAutomationId(button, "NativeMode-" + mode);
                    button.Click += OnNativeCommandClick;
                    NativeModeSwitch.Children.Add(button);
                    nativeModeButtons.Add(mode, button);
                }
            }

            foreach (var value in statusActions)
            {
                var item = value.GetObject();
                var id = GetString(item, "id");
                ButtonBase button;
                if (!nativeStatusActionButtons.TryGetValue(id, out button)) continue;
                button.IsEnabled = GetBoolean(item, "enabled");
                var toggle = button as ToggleButton;
                if (toggle != null) toggle.IsChecked = GetBoolean(item, "checked");
                AutomationProperties.SetName(button, GetString(item, "label"));
                ToolTipService.SetToolTip(button, GetString(item, "tooltip"));
            }
            foreach (var value in statusModes)
            {
                var item = value.GetObject();
                var mode = GetString(item, "mode");
                Button button;
                if (!nativeModeButtons.TryGetValue(mode, out button)) continue;
                var isChecked = GetBoolean(item, "checked");
                button.Content = GetString(item, "label");
                button.IsEnabled = GetBoolean(item, "enabled");
                button.Tag = GetString(item, "id");
                button.FontWeight = isChecked ? FontWeights.SemiBold : FontWeights.Normal;
                AutomationProperties.SetName(button, GetString(item, "tooltip"));
                ToolTipService.SetToolTip(button, GetString(item, "tooltip"));
            }

            lastStatusShowWordCount = GetBoolean(status, "showWordCount");
            NativeWordCount.Text = GetString(status, "wordCount");
            NativeCharCount.Text = GetString(status, "charCount");
            NativeReadTime.Text = GetString(status, "readTime");
            NativeCursorButton.Content = GetString(status, "cursorState");
            NativeCursorButton.IsEnabled = GetBoolean(status, "cursorEnabled");
            var cursorTip = GetString(status, "cursorTooltip");
            AutomationProperties.SetName(NativeCursorButton, cursorTip);
            ToolTipService.SetToolTip(NativeCursorButton, cursorTip);
            NativeStatusDirtyMark.Visibility = GetBoolean(status, "dirty") ? Visibility.Visible : Visibility.Collapsed;
            NativeSaveState.Text = GetString(status, "saveState");
            ToolTipService.SetToolTip(NativeSaveState, GetString(status, "saveTooltip"));
        }

        private async void OnNativeCursorClick(object sender, RoutedEventArgs e)
        {
            await ExecuteNativeCommandAsync("command:goToLine", true);
        }

        private void OnNativeStatusBarSizeChanged(object sender, SizeChangedEventArgs e)
        {
            UpdateNativeStatusBarLayout();
        }

        private void UpdateNativeStatusBarLayout()
        {
            if (NativeStatusBar.Visibility != Visibility.Visible) return;
            var width = NativeStatusBar.ActualWidth;
            var compact = width > 0 && width <= 700;
            var narrow = width > 0 && width <= 820;
            NativeCharCount.Visibility = lastStatusShowWordCount && !narrow ? Visibility.Visible : Visibility.Collapsed;
            NativeReadTime.Visibility = lastStatusShowWordCount && !narrow ? Visibility.Visible : Visibility.Collapsed;
            Grid.SetRow(NativeStatusDetails, compact ? 1 : 0);
            Grid.SetColumn(NativeStatusDetails, compact ? 0 : 1);
            Grid.SetColumnSpan(NativeStatusDetails, compact ? 2 : 1);
            NativeStatusDetails.HorizontalAlignment = compact ? HorizontalAlignment.Left : HorizontalAlignment.Right;
            NativeStatusDetails.Margin = compact ? new Thickness(0, 4, 0, 2) : new Thickness(12, 0, 0, 0);
        }

        private void ApplyNativePalette(bool dark, JsonObject palette)
        {
            var panelColor = ParseColor(GetString(palette, "panel"), dark ? ColorFromRgb(0x36, 0x3b, 0x40) : ColorFromRgb(0xff, 0xff, 0xff));
            var panelAltColor = ParseColor(GetString(palette, "panelAlt"), dark ? ColorFromRgb(0x2e, 0x33, 0x38) : ColorFromRgb(0xfa, 0xfa, 0xfa));
            var inkColor = ParseColor(GetString(palette, "ink"), dark ? ColorFromRgb(0xc8, 0xcc, 0xd0) : ColorFromRgb(0x33, 0x33, 0x33));
            var mutedColor = ParseColor(GetString(palette, "muted"), dark ? ColorFromRgb(0x8d, 0x94, 0x9a) : ColorFromRgb(0x77, 0x77, 0x77));
            var lineColor = ParseColor(GetString(palette, "line"), dark ? ColorFromRgb(0x4a, 0x50, 0x55) : ColorFromRgb(0xe5, 0xe5, 0xe5));
            var lineSoftColor = ParseColor(GetString(palette, "lineSoft"), dark ? ColorFromRgb(0x43, 0x49, 0x4f) : ColorFromRgb(0xee, 0xee, 0xee));
            var accentColor = ParseColor(GetString(palette, "accent"), dark ? ColorFromRgb(0x4e, 0x9a, 0xcf) : ColorFromRgb(0x41, 0x83, 0xc4));
            var accentInkColor = ParseColor(GetString(palette, "accentInk"), dark ? ColorFromRgb(0x10, 0x23, 0x1f) : ColorFromRgb(0xff, 0xff, 0xff));
            var goldColor = ParseColor(GetString(palette, "gold"), dark ? ColorFromRgb(0xc6, 0x90, 0x26) : ColorFromRgb(0xb0, 0x88, 0x00));

            activeAccentColor = accentColor;
            activeAccentInkColor = accentInkColor;

            var panelBrush = new SolidColorBrush(panelColor);
            var panelAltBrush = new SolidColorBrush(panelAltColor);
            var inkBrush = new SolidColorBrush(inkColor);
            var mutedBrush = new SolidColorBrush(mutedColor);
            activeInkBrush = inkBrush;
            activeMutedBrush = mutedBrush;
            var lineSoftBrush = new SolidColorBrush(lineSoftColor);
            var lineBrush = new SolidColorBrush(lineColor);
            var goldBrush = new SolidColorBrush(goldColor);
            var transparentBrush = new SolidColorBrush(Colors.Transparent);

            Background = panelBrush;
            NativeShell.Background = panelBrush;
            NativeShell.BorderBrush = lineSoftBrush;
            NativeStatusBar.Background = panelBrush;
            NativeStatusBar.BorderBrush = lineSoftBrush;
            NativeStatusDivider.Background = lineBrush;
            NativeModeTrack.Background = panelAltBrush;
            NativeModeTrack.BorderBrush = lineSoftBrush;
            NativeDirtyBadge.Foreground = goldBrush;
            NativeStatusDirtyMark.Foreground = goldBrush;
            NativeDocumentTitle.Foreground = NativeDocumentTitle.FocusState != FocusState.Unfocused ? inkBrush : mutedBrush;
            CompactMenuButton.Foreground = inkBrush;

            foreach (var button in nativeMenuButtons.Values)
            {
                button.Foreground = inkBrush;
            }
            foreach (var button in nativeActionButtons.Values)
            {
                button.Foreground = mutedBrush;
            }
            foreach (var button in nativeStatusActionButtons.Values)
            {
                button.Foreground = mutedBrush;
            }
            foreach (var button in nativeModeButtons.Values)
            {
                var isActive = button.FontWeight.Weight == FontWeights.SemiBold.Weight;
                button.Foreground = isActive ? inkBrush : mutedBrush;
                button.Background = isActive ? panelBrush : transparentBrush;
                button.BorderBrush = transparentBrush;
            }

            NativeWordCount.Foreground = mutedBrush;
            NativeCharCount.Foreground = mutedBrush;
            NativeReadTime.Foreground = mutedBrush;
            NativeCursorButton.Foreground = mutedBrush;
            NativeSaveState.Foreground = mutedBrush;

            ApplyTitleBarPalette(dark, palette);
        }

        private async Task<JsonObject> ShowNativeDialogAsync(JsonObject payload)
        {
            await nativeDialogGate.WaitAsync();
            try
            {
                if (activeNativeMenu != null) activeNativeMenu.Hide();

                var title = GetString(payload, "title");
                var message = GetString(payload, "message");
                var isInput = GetBoolean(payload, "input");
                var inputValue = GetString(payload, "inputValue");
                var inputLabel = GetString(payload, "inputLabel");
                var dark = GetBoolean(payload, "dark");
                var language = GetString(payload, "language");
                var buttonEntries = payload.GetNamedArray("buttons", new JsonArray());
                var palette = GetObject(payload, "palette");
                if (palette.Count > 0)
                {
                    activeAccentColor = ParseColor(GetString(palette, "accent"), activeAccentColor);
                    activeAccentInkColor = ParseColor(GetString(palette, "accentInk"), activeAccentInkColor);
                }

                var dialog = new ContentDialog
                {
                    Title = string.IsNullOrWhiteSpace(title) ? "ZenMD UWP" : title,
                    RequestedTheme = dark ? ElementTheme.Dark : ElementTheme.Light
                };
                if (!string.IsNullOrWhiteSpace(language)) dialog.Language = language;

                TextBox inputBox = null;
                if (isInput)
                {
                    inputBox = new TextBox
                    {
                        Text = inputValue,
                        Margin = new Thickness(0, 0, 0, 4)
                    };
                    if (!string.IsNullOrWhiteSpace(inputLabel))
                    {
                        AutomationProperties.SetName(inputBox, inputLabel);
                    }
                }

                if (buttonEntries.Count <= 2)
                {
                    if (buttonEntries.Count >= 1) dialog.PrimaryButtonText = GetString(buttonEntries[0].GetObject(), "label");
                    if (buttonEntries.Count >= 2) dialog.SecondaryButtonText = GetString(buttonEntries[1].GetObject(), "label");

                    var enterSubmitted = false;
                    if (inputBox != null)
                    {
                        var panel = new StackPanel();
                        if (!string.IsNullOrEmpty(message))
                        {
                            panel.Children.Add(new TextBlock
                            {
                                Text = message,
                                TextWrapping = TextWrapping.WrapWholeWords,
                                Margin = new Thickness(0, 0, 0, 10)
                            });
                        }
                        panel.Children.Add(inputBox);
                        dialog.Content = panel;
                        inputBox.KeyDown += (sender, args) =>
                        {
                            if (args.Key != VirtualKey.Enter) return;
                            args.Handled = true;
                            enterSubmitted = true;
                            dialog.Hide();
                        };
                        dialog.Opened += (sender, args) =>
                        {
                            inputBox.Focus(FocusState.Programmatic);
                            inputBox.SelectAll();
                        };
                    }
                    else
                    {
                        dialog.Content = new TextBlock
                        {
                            Text = message,
                            TextWrapping = TextWrapping.WrapWholeWords
                        };
                    }

                    var dlgResult = await dialog.ShowAsync();
                    var buttonIndex = -1;
                    if (enterSubmitted) buttonIndex = 0;
                    else if (dlgResult == ContentDialogResult.Primary && buttonEntries.Count >= 1) buttonIndex = 0;
                    else if (dlgResult == ContentDialogResult.Secondary && buttonEntries.Count >= 2) buttonIndex = 1;

                    return new JsonObject
                    {
                        ["canceled"] = JsonValue.CreateBooleanValue(buttonIndex < 0),
                        ["buttonIndex"] = JsonValue.CreateNumberValue(buttonIndex),
                        ["inputValue"] = JsonValue.CreateStringValue(inputBox != null ? inputBox.Text : string.Empty)
                    };
                }
                else
                {
                    var chosenIndex = -1;
                    var panel = new StackPanel();
                    if (!string.IsNullOrEmpty(message))
                    {
                        panel.Children.Add(new TextBlock
                        {
                            Text = message,
                            TextWrapping = TextWrapping.WrapWholeWords,
                            Margin = new Thickness(0, 0, 0, 16)
                        });
                    }
                    if (inputBox != null)
                    {
                        inputBox.Margin = new Thickness(0, 0, 0, 16);
                        panel.Children.Add(inputBox);
                    }

                    var buttonGrid = new Grid { HorizontalAlignment = HorizontalAlignment.Stretch };
                    Button firstButton = null;
                    for (var i = 0; i < buttonEntries.Count; i += 1)
                    {
                        buttonGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                        var entry = buttonEntries[i].GetObject();
                        var idx = i;
                        var btn = new Button
                        {
                            Content = GetString(entry, "label"),
                            HorizontalAlignment = HorizontalAlignment.Stretch,
                            HorizontalContentAlignment = HorizontalAlignment.Center,
                            Margin = i < buttonEntries.Count - 1 ? new Thickness(0, 0, 8, 0) : new Thickness(0)
                        };
                        if (GetBoolean(entry, "primary"))
                        {
                            btn.Background = new SolidColorBrush(activeAccentColor);
                            btn.Foreground = new SolidColorBrush(activeAccentInkColor);
                        }
                        btn.Click += (sender, args) =>
                        {
                            chosenIndex = idx;
                            dialog.Hide();
                        };
                        Grid.SetColumn(btn, i);
                        buttonGrid.Children.Add(btn);
                        if (i == 0) firstButton = btn;
                    }
                    panel.Children.Add(buttonGrid);
                    dialog.Content = panel;
                    dialog.Opened += (sender, args) =>
                    {
                        if (inputBox != null)
                        {
                            inputBox.Focus(FocusState.Programmatic);
                            inputBox.SelectAll();
                        }
                        else if (firstButton != null)
                        {
                            firstButton.Focus(FocusState.Programmatic);
                        }
                    };

                    await dialog.ShowAsync();
                    return new JsonObject
                    {
                        ["canceled"] = JsonValue.CreateBooleanValue(chosenIndex < 0),
                        ["buttonIndex"] = JsonValue.CreateNumberValue(chosenIndex),
                        ["inputValue"] = JsonValue.CreateStringValue(inputBox != null ? inputBox.Text : string.Empty)
                    };
                }
            }
            finally
            {
                if (NativePreferences.Visibility == Visibility.Visible) NativePreferences.FocusLastControl();
                else EditorWebView.Focus(FocusState.Programmatic);
                nativeDialogGate.Release();
            }
        }

        private JsonObject ShowNativeContextMenu(JsonObject payload)
        {
            if (!nativeShellReady) return new JsonObject { ["shown"] = JsonValue.CreateBooleanValue(false) };
            var contextId = GetString(payload, "contextId");
            var items = payload.GetNamedArray("items", new JsonArray());
            if (contextId.Length == 0 || items.Count == 0) return new JsonObject { ["shown"] = JsonValue.CreateBooleanValue(false) };

            var flyout = new MenuFlyout();
            var dark = GetBoolean(payload, "dark");
            flyout.MenuFlyoutPresenterStyle = GetMenuFlyoutPresenterStyle(dark ? ElementTheme.Dark : ElementTheme.Light);
            var invoked = false;

            Func<JsonObject, MenuFlyoutItemBase> buildItem = null;
            buildItem = entry =>
            {
                if (GetBoolean(entry, "separator")) return new MenuFlyoutSeparator();
                if (entry.ContainsKey("items"))
                {
                    var sub = new MenuFlyoutSubItem
                    {
                        Text = GetString(entry, "label"),
                        IsEnabled = GetBoolean(entry, "enabled")
                    };
                    foreach (var childValue in entry.GetNamedArray("items"))
                    {
                        sub.Items.Add(buildItem(childValue.GetObject()));
                    }
                    return sub;
                }
                var itemId = GetString(entry, "id");
                var control = new MenuFlyoutItem
                {
                    Text = NativeMenuText(entry),
                    IsEnabled = GetBoolean(entry, "enabled")
                };
                AutomationProperties.SetAutomationId(control, "NativeContext-" + itemId);
                control.Click += async (sender, args) =>
                {
                    invoked = true;
                    await ExecuteNativeContextItemAsync(contextId, itemId);
                };
                return control;
            };

            foreach (var value in items)
            {
                flyout.Items.Add(buildItem(value.GetObject()));
            }

            TrackNativeFlyout(flyout);
            flyout.Closed += async (sender, args) =>
            {
                if (invoked || nativeContextMenuId != contextId) return;
                try
                {
                    var cleared = await InvokeEditorShellAsync("clearContextMenu", contextId);
                    if (cleared == "true" && nativeContextMenuId == contextId && activeNativeMenu == null &&
                        !openingNativeMenu && nativeDialogGate.CurrentCount > 0 && EditorWorkspace.Visibility == Visibility.Visible)
                        EditorWebView.Focus(FocusState.Programmatic);
                }
                catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Close native context menu: " + ex.Message); }
            };

            nativeContextMenuId = contextId;
            if (activeNativeMenu != null) activeNativeMenu.Hide();
            var vx = payload.GetNamedNumber("x", 0);
            var vy = payload.GetNamedNumber("y", 0);
            var vw = Math.Max(1.0, payload.GetNamedNumber("viewportWidth", EditorWebView.ActualWidth));
            var vh = Math.Max(1.0, payload.GetNamedNumber("viewportHeight", EditorWebView.ActualHeight));
            var hostW = Math.Max(16.0, EditorWebView.ActualWidth);
            var hostH = Math.Max(16.0, EditorWebView.ActualHeight);
            var px = Math.Max(4.0, Math.Min(hostW - 4.0, (vx / vw) * hostW));
            var py = Math.Max(4.0, Math.Min(hostH - 4.0, (vy / vh) * hostH));
            flyout.ShowAt(EditorWebView, new Windows.Foundation.Point(px, py));
            return new JsonObject { ["shown"] = JsonValue.CreateBooleanValue(true) };
        }

        private async Task ExecuteNativeContextItemAsync(string contextId, string id)
        {
            if (!nativeShellReady || nativeContextMenuId != contextId) return;
            try
            {
                await CommitNativeTitleAsync();
                if (!nativeShellReady || nativeContextMenuId != contextId) return;
                EditorWebView.Focus(FocusState.Programmatic);
                await InvokeEditorShellAsync("executeContextMenuItem", contextId, id);
                ApplyNativeShellState(JsonObject.Parse(await InvokeEditorShellAsync("getShellState")));
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Native context menu: " + ex.Message); }
        }

        private static string NativeMenuText(JsonObject item)
        {
            var shortcut = GetString(item, "shortcut");
            return GetString(item, "label") + (shortcut.Length == 0 ? "" : "    " + shortcut);
        }

        private MenuFlyoutItemBase CreateNativeMenuItem(JsonObject item, string menuId)
        {
            if (GetBoolean(item, "separator")) return new MenuFlyoutSeparator();
            var id = GetString(item, "id");
            MenuFlyoutItem control = item.ContainsKey("checked") ? new ToggleMenuFlyoutItem() : new MenuFlyoutItem();
            control.Tag = id;
            AutomationProperties.SetAutomationId(control, "NativeItem-" + id);
            control.Click += OnNativeCommandClick;
            if (menuId != null) control.KeyDown += (sender, args) => {
                if (args.Key != VirtualKey.Left && args.Key != VirtualKey.Right) return;
                args.Handled = true;
                SwitchNativeMenu(menuId, args.Key == VirtualKey.Right ? 1 : -1, true);
            };
            if (!nativeMenuItems.ContainsKey(id)) nativeMenuItems.Add(id, new List<MenuFlyoutItem>());
            nativeMenuItems[id].Add(control);
            return control;
        }

        private void TrackNativeFlyout(MenuFlyout flyout)
        {
            flyout.Opened += (sender, args) => { activeNativeMenu = flyout; };
            flyout.Closed += (sender, args) => { if (activeNativeMenu == flyout) activeNativeMenu = null; };
        }

        private async void OnNativeMenuClick(object sender, RoutedEventArgs e)
        {
            var button = (Button)sender;
            await OpenNativeMenuAsync(button, nativeMenuFlyouts[(string)button.Tag]);
        }

        private async void OnCompactMenuClick(object sender, RoutedEventArgs e)
        {
            await OpenNativeMenuAsync(CompactMenuButton, compactMenu);
        }

        private async Task OpenNativeMenuAsync(Button button, MenuFlyout flyout)
        {
            if (!nativeShellReady || openingNativeMenu || flyout == null) return;
            openingNativeMenu = true;
            try
            {
                await CommitNativeTitleAsync();
                ApplyNativeShellState(JsonObject.Parse(await InvokeEditorShellAsync("prepareMenu")));
                if (!button.IsEnabled) return;
                if (activeNativeMenu != null) activeNativeMenu.Hide();
                flyout.ShowAt(button);
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Native menu: " + ex.Message); }
            finally { openingNativeMenu = false; }
        }

        private async void OnNativeCommandClick(object sender, RoutedEventArgs e)
        {
            await ExecuteNativeCommandAsync((string)((FrameworkElement)sender).Tag, sender is ButtonBase);
        }

        private async Task ExecuteNativeCommandAsync(string id, bool prepare)
        {
            if (!nativeShellReady) return;
            try
            {
                await CommitNativeTitleAsync();
                if (activeNativeMenu != null) activeNativeMenu.Hide();
                if (prepare) await InvokeEditorShellAsync("prepareMenu");
                // Focus the WebView before dispatch: the command may open a dialog
                // or search field whose DOM focus must not be overwritten afterwards.
                EditorWebView.Focus(FocusState.Programmatic);
                await InvokeEditorShellAsync("executeMenuItem", id);
                ApplyNativeShellState(JsonObject.Parse(await InvokeEditorShellAsync("getShellState")));
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Native command: " + ex.Message); }
        }

        private async void OnNativeShellKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Handled || !nativeShellReady) return;
            if (e.Key == VirtualKey.Escape && activeNativeMenu == null)
            {
                e.Handled = true;
                EditorWebView.Focus(FocusState.Keyboard);
                return;
            }
            if (e.Key == VirtualKey.F10)
            {
                e.Handled = true;
                var target = CompactMenuButton.Visibility == Visibility.Visible ? CompactMenuButton : nativeMenuButtons.Values.FirstOrDefault();
                if (target != null) target.Focus(FocusState.Keyboard);
                return;
            }
            var window = Windows.UI.Core.CoreWindow.GetForCurrentThread();
            Func<VirtualKey, bool> down = key => (window.GetKeyState(key) & Windows.UI.Core.CoreVirtualKeyStates.Down) != 0;
            var keyCode = (int)e.Key;
            var keyName = keyCode >= 48 && keyCode <= 90 ? ((char)keyCode).ToString()
                : keyCode >= 112 && keyCode <= 123 ? "F" + (keyCode - 111)
                : keyCode == 188 ? "," : keyCode == 187 ? "=" : keyCode == 189 ? "-" : keyCode == 191 ? "/" : "";
            if (keyName.Length == 0) return;
            var chord = (down(VirtualKey.Control) ? "Ctrl+" : "") + (down(VirtualKey.Menu) ? "Alt+" : "")
                + (down(VirtualKey.Shift) ? "Shift+" : "") + keyName;
            var match = nativeShellShortcuts.Select(value => value.GetObject()).FirstOrDefault(item =>
                GetBoolean(item, "enabled") && string.Equals(GetString(item, "shortcut"), chord, StringComparison.OrdinalIgnoreCase));
            if (match == null) return;
            // TextBox retains its own selection, clipboard and undo shortcuts.
            if (NativeDocumentTitle.FocusState != FocusState.Unfocused && down(VirtualKey.Control)
                && !down(VirtualKey.Menu) && new[] { VirtualKey.A, VirtualKey.C, VirtualKey.X, VirtualKey.V, VirtualKey.Z, VirtualKey.Y }.Contains(e.Key)) return;
            e.Handled = true;
            await ExecuteNativeCommandAsync(GetString(match, "id"), true);
        }

        private void OnNativeMenuKeyDown(object sender, KeyRoutedEventArgs e)
        {
            var button = (Button)sender;
            if (e.Key == VirtualKey.Down || e.Key == VirtualKey.Up)
            {
                e.Handled = true;
                OnNativeMenuClick(button, e);
            }
            else if (e.Key == VirtualKey.Left || e.Key == VirtualKey.Right)
            {
                e.Handled = true;
                SwitchNativeMenu((string)button.Tag, e.Key == VirtualKey.Right ? 1 : -1, false);
            }
            else if (e.Key == VirtualKey.Escape)
            {
                e.Handled = true;
                EditorWebView.Focus(FocusState.Keyboard);
            }
        }

        private async void SwitchNativeMenu(string id, int direction, bool open)
        {
            var buttons = NativeMenus.Children.Cast<Button>().ToList();
            var index = buttons.FindIndex(button => (string)button.Tag == id);
            var target = buttons[(index + direction + buttons.Count) % buttons.Count];
            target.Focus(FocusState.Keyboard);
            if (open) await OpenNativeMenuAsync(target, nativeMenuFlyouts[(string)target.Tag]);
        }

        private async Task CommitNativeTitleAsync()
        {
            if (!nativeShellReady || NativeDocumentTitle.Text == nativeDocumentTitle) return;
            var title = NativeDocumentTitle.Text;
            if (await InvokeEditorShellAsync("renameDocument", title) == "true") nativeDocumentTitle = title;
        }

        private void OnNativeTitleGotFocus(object sender, RoutedEventArgs e)
        {
            NativeDocumentTitle.Foreground = activeInkBrush;
        }

        private async void OnNativeTitleLostFocus(object sender, RoutedEventArgs e)
        {
            NativeDocumentTitle.Foreground = activeMutedBrush;
            try { await CommitNativeTitleAsync(); }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Native title: " + ex.Message); }
        }

        private async void OnNativeTitleKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Key != VirtualKey.Enter && e.Key != VirtualKey.Escape) return;
            e.Handled = true;
            try
            {
                if (e.Key == VirtualKey.Escape) NativeDocumentTitle.Text = nativeDocumentTitle;
                else await CommitNativeTitleAsync();
                EditorWebView.Focus(FocusState.Keyboard);
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Native title: " + ex.Message); }
        }

        private void OnNativeShellSizeChanged(object sender, SizeChangedEventArgs e) { UpdateNativeShellLayout(); }

        private void UpdateNativeShellLayout()
        {
            if (NativeShell.ActualWidth <= 0 || nativeMenuButtons.Count == 0) return;
            // Measure translated labels instead of choosing a language-specific breakpoint.
            var menuWidth = 0.0;
            foreach (var button in nativeMenuButtons.Values)
            {
                button.Measure(new Windows.Foundation.Size(double.PositiveInfinity, double.PositiveInfinity));
                menuWidth += button.DesiredSize.Width;
            }
            NativeQuickActions.Measure(new Windows.Foundation.Size(double.PositiveInfinity, double.PositiveInfinity));
            var compact = menuWidth + NativeQuickActions.DesiredSize.Width + 160 > NativeShell.ActualWidth;
            NativeMenus.Visibility = compact ? Visibility.Collapsed : Visibility.Visible;
            CompactMenuButton.Visibility = compact ? Visibility.Visible : Visibility.Collapsed;
            NativeDocumentTitle.TextAlignment = compact ? TextAlignment.Left : TextAlignment.Center;
        }

        private static string GetString(JsonObject source, string key)
        {
            if (source == null || !source.ContainsKey(key))
            {
                return string.Empty;
            }

            var value = source.GetNamedValue(key);
            return value.ValueType == JsonValueType.String ? value.GetString() : value.Stringify();
        }

        private static JsonObject GetObject(JsonObject source, string key)
        {
            if (source == null || !source.ContainsKey(key))
            {
                return new JsonObject();
            }

            var value = source.GetNamedValue(key);
            return value.ValueType == JsonValueType.Object ? value.GetObject() : new JsonObject();
        }

        private static bool GetBoolean(JsonObject source, string key)
        {
            if (source == null || !source.ContainsKey(key))
            {
                return false;
            }

            var value = source.GetNamedValue(key);
            return value.ValueType == JsonValueType.Boolean && value.GetBoolean();
        }

        private static string GetStringList(JsonObject source, string key)
        {
            if (source == null || !source.ContainsKey(key))
            {
                return string.Empty;
            }

            var values = source.GetNamedArray(key);
            var items = new List<string>();
            foreach (var value in values)
            {
                if (value.ValueType == JsonValueType.String)
                {
                    items.Add(value.GetString());
                }
            }

            return string.Join(", ", items);
        }

        private async Task<string> WaitForEditorReadyAsync()
        {
            var lastError = "editor readiness check timed out";
            var contentReady = false;

            for (var attempt = 1; attempt <= EditorReadinessAttempts; attempt += 1)
            {
                StatusText.Text = "Checking editor initialization " + attempt + "/" + EditorReadinessAttempts;

                try
                {
                    var response = await EditorWebView.InvokeScriptAsync("eval", new[] { EditorReadinessScript });
                    JsonObject result;
                    if (JsonObject.TryParse(response, out result))
                    {
                        if (GetBoolean(result, "ok"))
                        {
                            contentReady = true;
                            break;
                        }

                        var missing = GetStringList(result, "missing");
                        lastError = string.IsNullOrEmpty(missing) ? response : "missing " + missing;
                    }
                    else
                    {
                        lastError = "unexpected script response: " + response;
                    }
                }
                catch (Exception ex)
                {
                    lastError = ex.Message;
                }

                await Task.Delay(EditorReadinessDelayMs);
            }

            if (!contentReady)
            {
                return lastError;
            }

            return await WaitForNativeBridgeReadyAsync();
        }

        private async Task<string> WaitForNativeBridgeReadyAsync()
        {
            var lastError = "native bridge readiness check timed out";
            var checkId = string.Empty;

            try
            {
                checkId = await EditorWebView.InvokeScriptAsync("eval", new[] { EditorBridgeReadinessScript });
            }
            catch (Exception ex)
            {
                return ex.Message;
            }

            for (var attempt = 1; attempt <= EditorReadinessAttempts; attempt += 1)
            {
                StatusText.Text = "Checking native bridge " + attempt + "/" + EditorReadinessAttempts;

                try
                {
                    var response = await EditorWebView.InvokeScriptAsync("eval", new[] { EditorBridgeReadinessResultScript });
                    JsonObject result;
                    if (JsonObject.TryParse(response, out result))
                    {
                        if (GetString(result, "id") != checkId)
                        {
                            lastError = "unexpected native bridge check id";
                            await Task.Delay(EditorReadinessDelayMs);
                            continue;
                        }

                        if (GetBoolean(result, "ok"))
                        {
                            return null;
                        }

                        if (GetBoolean(result, "pending"))
                        {
                            await Task.Delay(EditorReadinessDelayMs);
                            continue;
                        }

                        lastError = GetString(result, "error");
                        if (string.IsNullOrEmpty(lastError))
                        {
                            lastError = response;
                        }
                    }
                    else
                    {
                        lastError = "unexpected script response: " + response;
                    }
                }
                catch (Exception ex)
                {
                    lastError = ex.Message;
                }

                await Task.Delay(EditorReadinessDelayMs);
            }

            return lastError;
        }

        private static JsonObject CreateReadyResponse()
        {
            return new JsonObject
            {
                ["ready"] = JsonValue.CreateBooleanValue(true)
            };
        }

        private static JsonObject SetWindowTitle(string title)
        {
            var safeTitle = NormalizeWindowTitle(title);
            ApplicationView.GetForCurrentView().Title = safeTitle;
            return new JsonObject
            {
                ["updated"] = JsonValue.CreateBooleanValue(true),
                ["title"] = JsonValue.CreateStringValue(safeTitle)
            };
        }

        private static JsonObject SetTitleBarTheme(JsonObject payload)
        {
            var theme = GetString(payload, "theme");
            var dark = GetBoolean(payload, "dark") ||
                string.Equals(theme, "dark", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(theme, "night", StringComparison.OrdinalIgnoreCase);
            var palette = GetObject(payload, "palette");
            ApplyTitleBarPalette(dark, palette);

            return new JsonObject
            {
                ["updated"] = JsonValue.CreateBooleanValue(true),
                ["theme"] = JsonValue.CreateStringValue(dark ? "night" : "github")
            };
        }

        private static void ApplyTitleBarPalette(bool dark, JsonObject palette)
        {
            var titleBar = ApplicationView.GetForCurrentView().TitleBar;
            var bg = ParseColor(GetString(palette, "panel"), dark ? ColorFromRgb(0x36, 0x3b, 0x40) : ColorFromRgb(0xff, 0xff, 0xff));
            var fg = ParseColor(GetString(palette, "ink"), dark ? ColorFromRgb(0xc8, 0xcc, 0xd0) : ColorFromRgb(0x33, 0x33, 0x33));
            var inactiveBg = ParseColor(GetString(palette, "panelAlt"), dark ? ColorFromRgb(0x2e, 0x33, 0x38) : ColorFromRgb(0xfa, 0xfa, 0xfa));
            var inactiveFg = ParseColor(GetString(palette, "muted"), dark ? ColorFromRgb(0x8d, 0x94, 0x9a) : ColorFromRgb(0x77, 0x77, 0x77));
            var hoverBg = ParseColor(GetString(palette, "hover"), dark ? ColorFromRgb(0x43, 0x49, 0x4f) : ColorFromRgb(0xf2, 0xf2, 0xf2));
            var accent = ParseColor(GetString(palette, "accent"), dark ? ColorFromRgb(0x4e, 0x9a, 0xcf) : ColorFromRgb(0x41, 0x83, 0xc4));
            var accentInk = ParseColor(GetString(palette, "accentInk"), dark ? ColorFromRgb(0x10, 0x23, 0x1f) : ColorFromRgb(0xff, 0xff, 0xff));

            titleBar.BackgroundColor = bg;
            titleBar.ForegroundColor = fg;
            titleBar.InactiveBackgroundColor = inactiveBg;
            titleBar.InactiveForegroundColor = inactiveFg;
            titleBar.ButtonBackgroundColor = bg;
            titleBar.ButtonForegroundColor = fg;
            titleBar.ButtonHoverBackgroundColor = hoverBg;
            titleBar.ButtonHoverForegroundColor = fg;
            titleBar.ButtonPressedBackgroundColor = accent;
            titleBar.ButtonPressedForegroundColor = accentInk;
            titleBar.ButtonInactiveBackgroundColor = inactiveBg;
            titleBar.ButtonInactiveForegroundColor = inactiveFg;
        }

        private static bool TryParseHexColor(string value, out Color color)
        {
            color = Colors.Transparent;
            if (string.IsNullOrWhiteSpace(value)) return false;
            var hex = value.Trim();
            if (hex.StartsWith("#", StringComparison.Ordinal)) hex = hex.Substring(1);
            if (hex.Length == 3)
            {
                hex = new string(new[] { hex[0], hex[0], hex[1], hex[1], hex[2], hex[2] });
            }
            if (hex.Length != 6) return false;
            byte r, g, b;
            if (!byte.TryParse(hex.Substring(0, 2), System.Globalization.NumberStyles.HexNumber, System.Globalization.CultureInfo.InvariantCulture, out r) ||
                !byte.TryParse(hex.Substring(2, 2), System.Globalization.NumberStyles.HexNumber, System.Globalization.CultureInfo.InvariantCulture, out g) ||
                !byte.TryParse(hex.Substring(4, 2), System.Globalization.NumberStyles.HexNumber, System.Globalization.CultureInfo.InvariantCulture, out b))
            {
                return false;
            }
            color = ColorFromRgb(r, g, b);
            return true;
        }

        private static Color ParseColor(string value, Color fallback)
        {
            Color parsed;
            return TryParseHexColor(value, out parsed) ? parsed : fallback;
        }

        private static Color ColorFromRgb(byte red, byte green, byte blue)
        {
            return Color.FromArgb(0xff, red, green, blue);
        }

        private static string NormalizeWindowTitle(string title)
        {
            var builder = new StringBuilder();
            var previousWasWhiteSpace = false;

            foreach (var character in title ?? string.Empty)
            {
                var isWhiteSpace = char.IsWhiteSpace(character) || char.IsControl(character);
                if (isWhiteSpace)
                {
                    if (!previousWasWhiteSpace && builder.Length > 0)
                    {
                        builder.Append(' ');
                    }
                    previousWasWhiteSpace = true;
                    continue;
                }

                builder.Append(character);
                previousWasWhiteSpace = false;
                if (builder.Length >= 140)
                {
                    break;
                }
            }

            var safeTitle = builder.ToString().Trim();
            if (string.IsNullOrWhiteSpace(safeTitle))
            {
                safeTitle = "ZenMD UWP";
            }
            if (safeTitle.Length > 140)
            {
                safeTitle = safeTitle.Substring(0, 137) + "...";
            }
            return safeTitle;
        }

        private async Task<JsonObject> OpenMarkdownAsync()
        {
            var picker = new FileOpenPicker
            {
                SuggestedStartLocation = PickerLocationId.DocumentsLibrary,
                ViewMode = PickerViewMode.List
            };
            picker.FileTypeFilter.Add(".md");
            picker.FileTypeFilter.Add(".markdown");
            picker.FileTypeFilter.Add(".txt");

            var file = await picker.PickSingleFileAsync();
            var result = new JsonObject();

            if (file == null)
            {
                result["canceled"] = JsonValue.CreateBooleanValue(true);
                return result;
            }

            result["canceled"] = JsonValue.CreateBooleanValue(false);
            result["fileName"] = JsonValue.CreateStringValue(file.Name);
            result["markdown"] = JsonValue.CreateStringValue(await FileIO.ReadTextAsync(file));
            result["token"] = JsonValue.CreateStringValue(AddToRecentFiles(file));
            return result;
        }

        private async Task<JsonObject> OpenRecentMarkdownAsync(string token)
        {
            var result = new JsonObject();

            if (string.IsNullOrWhiteSpace(token))
            {
                result["canceled"] = JsonValue.CreateBooleanValue(true);
                return result;
            }

            var file = token == currentMarkdownToken && currentMarkdownFile != null ? currentMarkdownFile :
                await StorageApplicationPermissions.MostRecentlyUsedList.GetFileAsync(token);
            result["canceled"] = JsonValue.CreateBooleanValue(false);
            result["fileName"] = JsonValue.CreateStringValue(file.Name);
            result["markdown"] = JsonValue.CreateStringValue(await FileIO.ReadTextAsync(file));
            result["token"] = JsonValue.CreateStringValue(AddToRecentFiles(file));
            return result;
        }

        private async Task<JsonObject> ReloadCurrentMarkdownAsync()
        {
            var result = new JsonObject();
            var file = currentMarkdownFile;
            var token = currentMarkdownToken;

            if (file == null)
            {
                result["available"] = JsonValue.CreateBooleanValue(false);
                return result;
            }

            result["available"] = JsonValue.CreateBooleanValue(true);
            result["fileName"] = JsonValue.CreateStringValue(file.Name);
            result["markdown"] = JsonValue.CreateStringValue(await FileIO.ReadTextAsync(file));
            result["token"] = JsonValue.CreateStringValue(token);
            return result;
        }

        private JsonObject RemoveRecentMarkdown(string token)
        {
            var removed = false;
            if (!string.IsNullOrWhiteSpace(token) && StorageApplicationPermissions.MostRecentlyUsedList.ContainsItem(token))
            {
                StorageApplicationPermissions.MostRecentlyUsedList.Remove(token);
                removed = true;
            }

            return new JsonObject
            {
                ["removed"] = JsonValue.CreateBooleanValue(removed)
            };
        }

        private JsonObject ClearRecentMarkdown()
        {
            StorageApplicationPermissions.MostRecentlyUsedList.Clear();
            return new JsonObject
            {
                ["cleared"] = JsonValue.CreateBooleanValue(true)
            };
        }

        private async Task<JsonObject> OpenTextAsync(string label, IEnumerable<string> extensions, string contentProperty)
        {
            var picker = new FileOpenPicker
            {
                SuggestedStartLocation = PickerLocationId.DocumentsLibrary,
                ViewMode = PickerViewMode.List
            };
            foreach (var extension in extensions)
            {
                picker.FileTypeFilter.Add(extension);
            }

            var file = await picker.PickSingleFileAsync();
            var result = new JsonObject();

            if (file == null)
            {
                result["canceled"] = JsonValue.CreateBooleanValue(true);
                return result;
            }

            result["canceled"] = JsonValue.CreateBooleanValue(false);
            result["fileName"] = JsonValue.CreateStringValue(file.Name);
            result[contentProperty] = JsonValue.CreateStringValue(await FileIO.ReadTextAsync(file));
            result["label"] = JsonValue.CreateStringValue(label);
            return result;
        }

        private static JsonObject ToggleFullScreen()
        {
            var view = Windows.UI.ViewManagement.ApplicationView.GetForCurrentView();
            bool entered;
            if (view.IsFullScreenMode)
            {
                view.ExitFullScreenMode();
                entered = false;
            }
            else
            {
                entered = view.TryEnterFullScreenMode();
            }
            return new JsonObject
            {
                ["fullScreen"] = JsonValue.CreateBooleanValue(view.IsFullScreenMode),
                ["entered"] = JsonValue.CreateBooleanValue(entered)
            };
        }

        private async Task<JsonObject> PrintDocumentAsync()
        {
            var response = await EditorWebView.InvokeScriptAsync("eval", new[] { EditorPrintScript });
            JsonObject result;
            if (JsonObject.TryParse(response, out result))
            {
                return result;
            }

            return new JsonObject
            {
                ["started"] = JsonValue.CreateBooleanValue(false),
                ["error"] = JsonValue.CreateStringValue("Print script returned an invalid response.")
            };
        }

        private static JsonObject CopyTextToClipboard(string text)
        {
            var data = new DataPackage();
            data.SetText(text ?? string.Empty);
            Clipboard.SetContent(data);
            Clipboard.Flush();
            return new JsonObject
            {
                ["copied"] = JsonValue.CreateBooleanValue(true)
            };
        }

        private static async Task<JsonObject> GetClipboardTextAsync()
        {
            var result = new JsonObject
            {
                ["ok"] = JsonValue.CreateBooleanValue(false),
                ["text"] = JsonValue.CreateStringValue(string.Empty)
            };
            try
            {
                var view = Clipboard.GetContent();
                if (view.Contains(StandardDataFormats.Text))
                {
                    var text = await view.GetTextAsync();
                    result["ok"] = JsonValue.CreateBooleanValue(true);
                    result["text"] = JsonValue.CreateStringValue(text ?? string.Empty);
                }
            }
            catch (Exception error)
            {
                result["error"] = JsonValue.CreateStringValue(error.Message ?? "clipboard unavailable");
            }
            return result;
        }

        private static JsonObject CopyHtmlToClipboard(string html, string text)
        {
            var data = new DataPackage();
            data.SetHtmlFormat(HtmlFormatHelper.CreateHtmlFormat(html ?? string.Empty));
            data.SetText(string.IsNullOrWhiteSpace(text) ? html ?? string.Empty : text);
            Clipboard.SetContent(data);
            Clipboard.Flush();
            return new JsonObject
            {
                ["copied"] = JsonValue.CreateBooleanValue(true),
                ["html"] = JsonValue.CreateBooleanValue(true)
            };
        }

        private JsonObject ShareDocument(string title, string markdown, string text, string html)
        {
            pendingShareTitle = string.IsNullOrWhiteSpace(title) ? "Markdown document" : title;
            pendingShareMarkdown = markdown ?? string.Empty;
            pendingShareText = text ?? string.Empty;
            pendingShareHtml = html ?? string.Empty;
            DataTransferManager.ShowShareUI();
            return new JsonObject
            {
                ["shared"] = JsonValue.CreateBooleanValue(true)
            };
        }

        private async void OnShareDataRequested(DataTransferManager sender, DataRequestedEventArgs args)
        {
            var request = args.Request;
            var deferral = request.GetDeferral();
            var title = string.IsNullOrWhiteSpace(pendingShareTitle) ? "Markdown document" : pendingShareTitle;
            var text = string.IsNullOrWhiteSpace(pendingShareMarkdown) ? pendingShareText : pendingShareMarkdown;

            try
            {
                request.Data.Properties.Title = title;
                request.Data.Properties.Description = "Markdown document from ZenMD UWP";
                request.Data.SetText(text ?? string.Empty);

                if (!string.IsNullOrWhiteSpace(pendingShareHtml))
                {
                    request.Data.SetHtmlFormat(HtmlFormatHelper.CreateHtmlFormat(pendingShareHtml));
                }

                try
                {
                    var markdownFile = await CreateShareMarkdownFileAsync(title, text);
                    request.Data.SetStorageItems(new[] { markdownFile });
                }
                catch
                {
                    request.Data.Properties.Description = "Markdown document from ZenMD UWP";
                }
            }
            finally
            {
                deferral.Complete();
            }
        }

        private static async Task<StorageFile> CreateShareMarkdownFileAsync(string title, string markdown)
        {
            var fileName = NormalizeMarkdownShareFileName(title);
            var file = await ApplicationData.Current.TemporaryFolder.CreateFileAsync(
                fileName,
                CreationCollisionOption.ReplaceExisting);
            await FileIO.WriteTextAsync(file, markdown ?? string.Empty);
            return file;
        }

        private static string NormalizeMarkdownShareFileName(string title)
        {
            var name = string.IsNullOrWhiteSpace(title) ? "Markdown document" : title.Trim();
            foreach (var invalid in System.IO.Path.GetInvalidFileNameChars())
            {
                name = name.Replace(invalid, '-');
            }

            name = name.Trim();
            if (string.IsNullOrWhiteSpace(name))
            {
                name = "Markdown document";
            }

            return name.EndsWith(".md", StringComparison.OrdinalIgnoreCase) ||
                name.EndsWith(".markdown", StringComparison.OrdinalIgnoreCase) ||
                name.EndsWith(".txt", StringComparison.OrdinalIgnoreCase)
                ? name
                : name + ".md";
        }

        private async Task<JsonObject> ReadDocumentOpenAsync(string requestId)
        {
            DocumentOpenRequest request;
            if (!documentOpenRequests.TryGetValue(requestId, out request) || request.File == null)
                throw new InvalidOperationException("No file belongs to this document open request.");
            return new JsonObject { ["markdown"] = JsonValue.CreateStringValue(await FileIO.ReadTextAsync(request.File)) };
        }

        private JsonObject CompleteDocumentOpen(string requestId, bool accepted)
        {
            DocumentOpenRequest request;
            if (!documentOpenRequests.TryGetValue(requestId, out request)) throw new InvalidOperationException("Unknown document open request.");
            documentOpenRequests.Remove(requestId);
            if (accepted)
            {
                fileBindingGeneration += 1;
                currentMarkdownFile = request.File;
                currentMarkdownToken = request.Token;
            }
            request.Completion.TrySetResult(accepted);
            return new JsonObject { ["accepted"] = JsonValue.CreateBooleanValue(accepted) };
        }

        private async Task<JsonObject> BindMarkdownFileAsync(string token, bool accepted)
        {
            if (!accepted) return new JsonObject();
            var generation = ++fileBindingGeneration;
            var file = string.IsNullOrEmpty(token) ? null : token == currentMarkdownToken ? currentMarkdownFile :
                await StorageApplicationPermissions.MostRecentlyUsedList.GetFileAsync(token);
            if (generation == fileBindingGeneration)
            {
                currentMarkdownFile = file;
                currentMarkdownToken = token;
            }
            return new JsonObject { ["bound"] = JsonValue.CreateBooleanValue(generation == fileBindingGeneration) };
        }

        private async Task<bool> OfferDocumentAsync(StorageFile file, string fileName, string markdown, string token)
        {
            var requestId = Guid.NewGuid().ToString("N");
            var request = new DocumentOpenRequest { File = file, Token = token };
            documentOpenRequests.Add(requestId, request);
            try
            {
                // InvokeScriptAsync cannot await a JavaScript Promise. Acceptance
                // arrives through ScriptNotify after the editor's async dialog.
                var script = "window.MarkdownStudioUwp.openFromNative(" +
                    JsonValue.CreateStringValue(fileName).Stringify() + "," +
                    JsonValue.CreateStringValue(markdown).Stringify() + "," +
                    JsonValue.CreateStringValue(token).Stringify() + "," +
                    JsonValue.CreateStringValue(requestId).Stringify() + "); 'pending';";
                await EditorWebView.InvokeScriptAsync("eval", new[] { script });
                return await request.Completion.Task;
            }
            finally { documentOpenRequests.Remove(requestId); }
        }

        private async Task<string> LoadActivatedFileAsync()
        {
            var file = pendingActivatedFile;
            if (file == null)
            {
                return null;
            }

            try
            {
                var markdown = await FileIO.ReadTextAsync(file);
                var recentToken = AddToRecentFiles(file);
                if (!await OfferDocumentAsync(file, file.Name, markdown, recentToken))
                {
                    if (pendingActivatedFile == file) pendingActivatedFile = null;
                    return "File activation was canceled because the current document has unsaved changes.";
                }

                if (pendingActivatedFile == file) pendingActivatedFile = null;
                return null;
            }
            catch (Exception ex)
            {
                return "Failed to open activated file '" + file.Name + "': " + ex.Message;
            }
        }

        private async Task<string> LoadSharedDocumentAsync()
        {
            var document = pendingSharedDocument;
            if (document == null)
            {
                return null;
            }

            try
            {
                var fileName = string.IsNullOrWhiteSpace(document.FileName) ? "Shared document.md" : document.FileName;
                var markdown = document.Markdown ?? string.Empty;
                if (!await OfferDocumentAsync(null, fileName, markdown, string.Empty))
                {
                    if (pendingSharedDocument == document) pendingSharedDocument = null;
                    return "Shared content was canceled because the current document has unsaved changes.";
                }

                if (pendingSharedDocument == document) pendingSharedDocument = null;
                ShowStatus("Opened shared document");
                return null;
            }
            catch (Exception ex)
            {
                return "Failed to open shared content: " + ex.Message;
            }
        }

        private async Task<JsonObject> SaveMarkdownAsync(string title, string text, bool saveAs, string preferredExtension = ".md", string token = null)
        {
            if (!saveAs)
            {
                var target = token == null || token == currentMarkdownToken ? currentMarkdownFile :
                    (string.IsNullOrEmpty(token) ? null : await StorageApplicationPermissions.MostRecentlyUsedList.GetFileAsync(token));
                if (target == null) throw new InvalidOperationException("No Markdown save target was supplied.");
                return await WriteTextToFileAsync(target, text);
            }

            var extension = new[] { ".md", ".markdown", ".txt" }.Contains(preferredExtension) ? preferredExtension : ".md";
            var file = await PickSaveFileAsync(title, extension, "Markdown document", new[] { ".md", ".markdown", ".txt" });
            var result = new JsonObject();

            if (file == null)
            {
                result["canceled"] = JsonValue.CreateBooleanValue(true);
                return result;
            }

            return await WriteTextToFileAsync(file, text);
        }

        private async Task<JsonObject> RevealCurrentFileAsync()
        {
            var result = new JsonObject();
            var file = currentMarkdownFile;

            if (file == null)
            {
                result["launched"] = JsonValue.CreateBooleanValue(false);
                result["error"] = JsonValue.CreateStringValue("No current Markdown file is bound.");
                return result;
            }

            var parent = await file.GetParentAsync();
            if (parent == null)
            {
                result["launched"] = JsonValue.CreateBooleanValue(false);
                result["error"] = JsonValue.CreateStringValue("The current file folder is unavailable.");
                return result;
            }

            var launched = await Launcher.LaunchFolderAsync(parent);
            result["launched"] = JsonValue.CreateBooleanValue(launched);
            result["fileName"] = JsonValue.CreateStringValue(file.Name);
            result["folderName"] = JsonValue.CreateStringValue(parent.Name);
            if (!launched)
            {
                result["error"] = JsonValue.CreateStringValue("Windows could not open the current file folder.");
            }

            return result;
        }

        private JsonObject GetCurrentFilePath()
        {
            var result = new JsonObject();

            if (currentMarkdownFile == null)
            {
                result["available"] = JsonValue.CreateBooleanValue(false);
                result["error"] = JsonValue.CreateStringValue("No current Markdown file is bound.");
                return result;
            }

            var path = currentMarkdownFile.Path ?? string.Empty;
            if (string.IsNullOrWhiteSpace(path))
            {
                result["available"] = JsonValue.CreateBooleanValue(false);
                result["error"] = JsonValue.CreateStringValue("The current file path is unavailable.");
                return result;
            }

            result["available"] = JsonValue.CreateBooleanValue(true);
            result["fileName"] = JsonValue.CreateStringValue(currentMarkdownFile.Name);
            result["path"] = JsonValue.CreateStringValue(path);
            return result;
        }

        private static async Task<JsonObject> OpenExternalLinkAsync(string uriText)
        {
            var result = new JsonObject();
            Uri uri;
            if (!Uri.TryCreate(uriText, UriKind.Absolute, out uri) || !IsSupportedExternalLink(uri))
            {
                result["launched"] = JsonValue.CreateBooleanValue(false);
                result["error"] = JsonValue.CreateStringValue("Only http, https, mailto, and tel links can be opened.");
                return result;
            }

            var launched = await Launcher.LaunchUriAsync(uri);
            result["launched"] = JsonValue.CreateBooleanValue(launched);
            result["uri"] = JsonValue.CreateStringValue(uri.AbsoluteUri);
            if (!launched)
            {
                result["error"] = JsonValue.CreateStringValue("Windows could not open the link.");
            }

            return result;
        }

        private static bool IsSupportedExternalLink(Uri uri)
        {
            return string.Equals(uri.Scheme, "http", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(uri.Scheme, "https", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(uri.Scheme, "mailto", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(uri.Scheme, "tel", StringComparison.OrdinalIgnoreCase);
        }

        // Folder access is granted by the user, kept independently of a file
        // binding, and checked against the exact document on every request.
        private const string ImageFolderAccessToken = "zenmd-document-image-folder";

        private async Task<StorageFile> GetDocumentImageFileAsync(string token)
        {
            if (string.IsNullOrWhiteSpace(token)) throw new InvalidOperationException("Save the document before using local image files.");
            return token == currentMarkdownToken && currentMarkdownFile != null ? currentMarkdownFile :
                await StorageApplicationPermissions.MostRecentlyUsedList.GetFileAsync(token);
        }

        private async Task<StorageFolder> GetDocumentImageFolderAsync(StorageFile file)
        {
            try
            {
                var folder = await file.GetParentAsync();
                if (folder != null) return folder;
            }
            catch (UnauthorizedAccessException) { }
            if (StorageApplicationPermissions.FutureAccessList.ContainsItem(ImageFolderAccessToken))
            {
                try
                {
                    var folder = await StorageApplicationPermissions.FutureAccessList.GetFolderAsync(ImageFolderAccessToken);
                    if (string.Equals(folder.Path, Path.GetDirectoryName(file.Path), StringComparison.OrdinalIgnoreCase)) return folder;
                }
                catch (Exception) { StorageApplicationPermissions.FutureAccessList.Remove(ImageFolderAccessToken); }
            }
            return null;
        }

        private async Task<JsonObject> AuthorizeDocumentImagesAsync(string token)
        {
            var file = await GetDocumentImageFileAsync(token);
            var picker = new FolderPicker { SuggestedStartLocation = PickerLocationId.DocumentsLibrary };
            picker.FileTypeFilter.Add("*");
            var folder = await picker.PickSingleFolderAsync();
            if (folder == null) return new JsonObject { ["canceled"] = JsonValue.CreateBooleanValue(true) };
            if (!string.Equals(folder.Path, Path.GetDirectoryName(file.Path), StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Choose the folder containing " + file.Name + ".");
            StorageApplicationPermissions.FutureAccessList.AddOrReplace(ImageFolderAccessToken, folder);
            return new JsonObject { ["authorized"] = JsonValue.CreateBooleanValue(true) };
        }

        private async Task<JsonObject> ResolveDocumentImagesAsync(string token, JsonArray sources)
        {
            var file = await GetDocumentImageFileAsync(token);
            var folder = await GetDocumentImageFolderAsync(file);
            var resources = new JsonObject();
            var errors = new JsonObject();
            foreach (var value in sources)
            {
                var source = value.GetString();
                try
                {
                    if (folder == null) throw new UnauthorizedAccessException("Allow access to the document folder to load this image.");
                    var relative = Uri.UnescapeDataString(source.Split('#', '?')[0]).Replace('/', '\\');
                    if (string.IsNullOrWhiteSpace(relative) || Path.IsPathRooted(relative) ||
                        relative.Split('\\').Any(part => part == "..") || relative.IndexOf(':') >= 0)
                        throw new InvalidOperationException("Local images must be inside the document folder. Copy this image into that folder and update its link.");
                    var parts = relative.Split(new[] { '\\' }, StringSplitOptions.RemoveEmptyEntries).Where(part => part != ".").ToArray();
                    if (parts.Length == 0) throw new InvalidOperationException("The image path is empty.");
                    var imageFolder = folder;
                    for (var index = 0; index < parts.Length - 1; index++) imageFolder = await imageFolder.GetFolderAsync(parts[index]);
                    var image = await imageFolder.GetFileAsync(parts[parts.Length - 1]);
                    if (!image.ContentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
                        throw new InvalidOperationException("The linked file is not an image.");
                    var bytes = await FileIO.ReadBufferAsync(image);
                    resources[source] = JsonValue.CreateStringValue("data:" + image.ContentType + ";base64," + CryptographicBuffer.EncodeToBase64String(bytes));
                }
                catch (Exception ex) { errors[source] = JsonValue.CreateStringValue(ex.Message); }
            }
            return new JsonObject
            {
                ["resources"] = resources, ["errors"] = errors,
                ["needsFolderAccess"] = JsonValue.CreateBooleanValue(folder == null)
            };
        }

        private async Task<JsonObject> StoreDocumentImageAsync(string token, string fileName, string dataUrl)
        {
            var document = await GetDocumentImageFileAsync(token);
            var folder = await GetDocumentImageFolderAsync(document);
            if (folder == null)
                return new JsonObject { ["needsFolderAccess"] = JsonValue.CreateBooleanValue(true) };
            var separator = dataUrl.IndexOf(',');
            if (separator < 0 || !dataUrl.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase) ||
                !dataUrl.Substring(0, separator).EndsWith(";base64", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("The image could not be read as image data.");
            var bytes = CryptographicBuffer.DecodeFromBase64String(dataUrl.Substring(separator + 1));
            var mime = dataUrl.Substring(5, separator - 5).Split(';')[0].ToLowerInvariant();
            var extensions = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["image/png"] = ".png", ["image/jpeg"] = ".jpg", ["image/gif"] = ".gif",
                ["image/bmp"] = ".bmp", ["image/svg+xml"] = ".svg", ["image/webp"] = ".webp",
                ["image/x-icon"] = ".ico", ["image/vnd.microsoft.icon"] = ".ico",
                ["image/tiff"] = ".tiff", ["image/avif"] = ".avif"
            };
            string extension;
            if (!extensions.TryGetValue(mime, out extension)) throw new InvalidOperationException("This image type cannot be stored as a local attachment. Turn off relative image paths to embed it instead.");
            var assetsName = Path.GetFileNameWithoutExtension(document.Name) + ".assets";
            var assets = await folder.CreateFolderAsync(assetsName, CreationCollisionOption.OpenIfExists);
            var safeName = Path.GetFileName(fileName ?? string.Empty);
            if (string.IsNullOrWhiteSpace(safeName)) throw new InvalidOperationException("The image needs a file name.");
            safeName = Path.GetFileNameWithoutExtension(safeName) + extension;
            var image = await assets.CreateFileAsync(safeName, CreationCollisionOption.GenerateUniqueName);
            try
            {
                CachedFileManager.DeferUpdates(image);
                await FileIO.WriteBufferAsync(image, bytes);
                var status = await CachedFileManager.CompleteUpdatesAsync(image);
                if (status != FileUpdateStatus.Complete) throw new InvalidOperationException("The image file could not be committed. The image was not inserted.");
            }
            catch
            {
                try { await image.DeleteAsync(); } catch (Exception) { }
                throw;
            }
            return new JsonObject
            {
                ["complete"] = JsonValue.CreateBooleanValue(true),
                ["source"] = JsonValue.CreateStringValue(Uri.EscapeDataString(assets.Name) + "/" + Uri.EscapeDataString(image.Name))
            };
        }

        private static StorageFile lastExportFile;

        private async Task<JsonObject> SaveTextAsync(string title, string text, string defaultExtension, string label, IEnumerable<string> extensions, bool startInDocuments = false)
        {
            var file = await PickSaveFileAsync(title, defaultExtension, label, extensions, startInDocuments);
            var result = new JsonObject();

            if (file == null)
            {
                result["canceled"] = JsonValue.CreateBooleanValue(true);
                return result;
            }

            var writeResult = await WriteTextToFileAsync(file, text);
            if (GetBoolean(writeResult, "complete"))
            {
                lastExportFile = file;
            }
            return writeResult;
        }

        private async Task<JsonObject> RevealLastExportAsync()
        {
            var file = lastExportFile;
            if (file == null)
            {
                return new JsonObject { ["revealed"] = JsonValue.CreateBooleanValue(false) };
            }
            try
            {
                var folder = await file.GetParentAsync();
                var launched = await Windows.System.Launcher.LaunchFolderAsync(folder);
                return new JsonObject { ["revealed"] = JsonValue.CreateBooleanValue(launched) };
            }
            catch (Exception)
            {
                return new JsonObject { ["revealed"] = JsonValue.CreateBooleanValue(false) };
            }
        }

        private static JsonObject GetOsTheme()
        {
            var dark = Application.Current.RequestedTheme == ApplicationTheme.Dark;
            return new JsonObject { ["theme"] = JsonValue.CreateStringValue(dark ? "dark" : "light") };
        }

#if DEBUG
        private async Task WriteDebugImageSelfTestResultAsync()
        {
            var report = new JsonObject
            {
                ["startedAt"] = JsonValue.CreateStringValue(DateTimeOffset.UtcNow.ToString("o")),
                ["editorReady"] = JsonValue.CreateBooleanValue(editorReady)
            };
            try
            {
                const string snapshotScript = "JSON.stringify({source:document.getElementById('markdownInput').value,title:document.getElementById('docTitle').value,mode:window.__MarkdownStudioTest.getMode()})";
                var before = await EditorWebView.InvokeScriptAsync("eval", new[] { snapshotScript });
                report["result"] = await DebugRunImageSelfTestAsync();
                var after = await EditorWebView.InvokeScriptAsync("eval", new[] { snapshotScript });
                report["documentUnchanged"] = JsonValue.CreateBooleanValue(before == after);
                var identity = await EditorWebView.InvokeScriptAsync("eval", new[] { "JSON.stringify({release:window.ZenMDRelease||null,url:location.href,title:document.title,imageHook:typeof window.__MarkdownStudioTest.debugRunImageSelfTest})" });
                report["webIdentity"] = JsonObject.Parse(identity);
                report["ok"] = JsonValue.CreateBooleanValue(GetBoolean(GetObject(report, "result"), "ok") && before == after);
            }
            catch (Exception ex)
            {
                report["ok"] = JsonValue.CreateBooleanValue(false);
                report["error"] = JsonValue.CreateStringValue(ex.ToString());
            }
            report["completedAt"] = JsonValue.CreateStringValue(DateTimeOffset.UtcNow.ToString("o"));
            var output = await ApplicationData.Current.TemporaryFolder.CreateFileAsync("zenmd-image-selftest.json", CreationCollisionOption.ReplaceExisting);
            await FileIO.WriteTextAsync(output, report.Stringify());
            ShowStatus(GetBoolean(report, "ok") ? "UWP image self-test passed" : "UWP image self-test failed");
        }

        private async Task<JsonObject> DebugRunImageSelfTestAsync()
        {
            const string expected = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=";
            var folder = await ApplicationData.Current.TemporaryFolder.CreateFolderAsync("ZenMD-image-selftest-" + Guid.NewGuid().ToString("N"), CreationCollisionOption.FailIfExists);
            string token = null;
            try
            {
                var document = await folder.CreateFileAsync("Image document.md", CreationCollisionOption.FailIfExists);
                token = AddToRecentFiles(document);
                var first = await StoreDocumentImageAsync(token, "picture.txt", expected);
                var second = await StoreDocumentImageAsync(token, "picture.png", expected);
                var firstSource = GetString(first, "source");
                var secondSource = GetString(second, "source");
                var savedMarkdown = "![image](" + firstSource + ")";
                var write = await SaveMarkdownAsync(document.DisplayName, savedMarkdown, false, ".md", token);
                var resolved = await ResolveDocumentImagesAsync(token, new JsonArray { JsonValue.CreateStringValue(firstSource), JsonValue.CreateStringValue(secondSource), JsonValue.CreateStringValue("../outside.png") });
                var resources = GetObject(resolved, "resources");
                var errors = GetObject(resolved, "errors");
                var ok = GetBoolean(first, "complete") && GetBoolean(second, "complete") && firstSource != secondSource &&
                    GetString(resources, firstSource) == expected && GetString(resources, secondSource) == expected &&
                    errors.ContainsKey("../outside.png") && (await FileIO.ReadTextAsync(document)) == savedMarkdown &&
                    firstSource.EndsWith(".png", StringComparison.OrdinalIgnoreCase) && GetBoolean(write, "complete");
                return new JsonObject
                {
                    ["ok"] = JsonValue.CreateBooleanValue(ok),
                    ["complete"] = JsonValue.CreateBooleanValue(ok),
                    ["collisionSafe"] = JsonValue.CreateBooleanValue(firstSource != secondSource),
                    ["imageRoundTrip"] = JsonValue.CreateBooleanValue(GetString(resources, firstSource) == expected),
                    ["extensionMatchesMime"] = JsonValue.CreateBooleanValue(firstSource.EndsWith(".png", StringComparison.OrdinalIgnoreCase)),
                    ["markdownWriteComplete"] = JsonValue.CreateBooleanValue(GetBoolean(write, "complete")),
                    ["outsideFolderRejected"] = JsonValue.CreateBooleanValue(errors.ContainsKey("../outside.png"))
                };
            }
            finally
            {
                if (token != null && StorageApplicationPermissions.MostRecentlyUsedList.ContainsItem(token)) StorageApplicationPermissions.MostRecentlyUsedList.Remove(token);
                await folder.DeleteAsync(StorageDeleteOption.PermanentDelete);
            }
        }

        private async Task<JsonObject> DebugRunFileSelfTestAsync(string markdown)
        {
            var result = new JsonObject();
            var fileName = "MarkdownStudio.Uwp.FileSelfTest.md";
            var initialMarkdown = "# UWP File Self Test\r\n\r\nLoaded through StorageFile activation.";
            var savedMarkdown = string.IsNullOrEmpty(markdown)
                ? "# UWP File Self Test\r\n\r\nSaved through native bridge."
                : markdown + "\r\n\r\nSaved through native bridge self-test.";

            var file = await ApplicationData.Current.TemporaryFolder.CreateFileAsync(
                fileName,
                CreationCollisionOption.ReplaceExisting);
            await FileIO.WriteTextAsync(file, initialMarkdown);

            pendingActivatedFile = file;
            var loadError = await LoadActivatedFileAsync();
            if (!string.IsNullOrEmpty(loadError))
            {
                throw new InvalidOperationException(loadError);
            }

            currentMarkdownFile = file;
            var writeResult = await SaveMarkdownAsync(file.DisplayName, savedMarkdown, false);
            var savedText = await FileIO.ReadTextAsync(file);
            var ok = savedText == savedMarkdown && GetBoolean(writeResult, "complete");
            pendingActivatedFile = file;
            var reloadError = await LoadActivatedFileAsync();
            if (!string.IsNullOrEmpty(reloadError))
            {
                throw new InvalidOperationException(reloadError);
            }

            result["ok"] = JsonValue.CreateBooleanValue(ok);
            result["applied"] = JsonValue.CreateBooleanValue(true);
            result["token"] = JsonValue.CreateStringValue(currentMarkdownToken);
            result["fileName"] = JsonValue.CreateStringValue(file.Name);
            result["markdown"] = JsonValue.CreateStringValue(savedText);
            result["complete"] = JsonValue.CreateBooleanValue(GetBoolean(writeResult, "complete"));
            result["pathHint"] = JsonValue.CreateStringValue(file.Path);
            return result;
        }
#endif

        private static async Task<JsonObject> WriteTextToFileAsync(StorageFile file, string text)
        {
            CachedFileManager.DeferUpdates(file);
            await FileIO.WriteTextAsync(file, text ?? string.Empty);
            var status = await CachedFileManager.CompleteUpdatesAsync(file);

            var result = new JsonObject();
            result["canceled"] = JsonValue.CreateBooleanValue(false);
            result["fileName"] = JsonValue.CreateStringValue(file.Name);
            result["token"] = JsonValue.CreateStringValue(AddToRecentFiles(file));
            result["complete"] = JsonValue.CreateBooleanValue(status == FileUpdateStatus.Complete);
            return result;
        }

        private static string AddToRecentFiles(StorageFile file)
        {
            return file == null
                ? string.Empty
                : StorageApplicationPermissions.MostRecentlyUsedList.Add(file, file.Name);
        }

        private static async Task<StorageFile> PickSaveFileAsync(string title, string defaultExtension, string label, IEnumerable<string> extensions, bool startInDocuments = true)
        {
            var picker = new FileSavePicker
            {
                SuggestedStartLocation = startInDocuments
                    ? PickerLocationId.DocumentsLibrary
                    : PickerLocationId.ComputerFolder,
                SuggestedFileName = SanitizeSuggestedFileName(title)
            };
            picker.FileTypeChoices.Add(label, new List<string>(extensions));
            picker.DefaultFileExtension = defaultExtension;
            return await picker.PickSaveFileAsync();
        }

        private static string SanitizeSuggestedFileName(string value)
        {
            var name = string.IsNullOrWhiteSpace(value) ? "document" : value.Trim();
            foreach (var invalid in System.IO.Path.GetInvalidFileNameChars())
            {
                name = name.Replace(invalid, '-');
            }

            return name;
        }

        private void SetStatusOverlay(bool visible, bool loading)
        {
            StatusOverlay.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
            StatusSpinner.IsActive = visible && loading;
            StatusSpinner.Visibility = visible && loading ? Visibility.Visible : Visibility.Collapsed;
        }

        private void ShowStatus(string message)
        {
            SetStatusOverlay(true, false);
            StatusText.Text = message;
        }

        private async Task SendBridgeResponseAsync(string id, bool ok, JsonObject payload, string error)
        {
            var response = new JsonObject
            {
                ["id"] = JsonValue.CreateStringValue(id ?? string.Empty),
                ["ok"] = JsonValue.CreateBooleanValue(ok),
                ["payload"] = payload ?? new JsonObject()
            };

            if (!string.IsNullOrEmpty(error))
            {
                response["error"] = JsonValue.CreateStringValue(error);
            }

            var script = "window.MarkdownStudioUwp && window.MarkdownStudioUwp.receive(" + JsonValue.CreateStringValue(response.Stringify()).Stringify() + ");";
            await EditorWebView.InvokeScriptAsync("eval", new[] { script });
        }
    }
}

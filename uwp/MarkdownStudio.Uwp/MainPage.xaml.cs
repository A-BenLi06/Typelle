using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Windows.ApplicationModel;
using Windows.ApplicationModel.DataTransfer;
using Windows.Data.Json;
using Windows.Storage;
using Windows.Storage.AccessCache;
using Windows.Storage.Pickers;
using Windows.System;
using Windows.UI;
using Windows.UI.Core;
using Windows.UI.Text;
using Windows.UI.ViewManagement;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Controls;
using Windows.UI.Xaml.Controls.Primitives;
using Windows.UI.Xaml.Automation;
using Windows.UI.Xaml.Documents;
using Windows.UI.Xaml.Input;
using Windows.UI.Xaml.Media;
using Windows.UI.Xaml.Media.Animation;
using Windows.UI.Xaml.Media.Imaging;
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
        private string pendingActivatedToken;
        private App.PendingSharedDocument pendingSharedDocument;
        private string pendingShareTitle;
        private string pendingShareMarkdown;
        private string pendingShareText;
        private string pendingShareHtml;
        private bool editorReady;
        private bool nativeShellReady;
        private readonly Dictionary<UIElement, Storyboard> entranceMotions = new Dictionary<UIElement, Storyboard>();
        private SystemNavigationManager systemNavigation;
        private string webModalBackTarget = string.Empty;
        private bool webModalBackPending;
        private string nativeDocumentTitle = string.Empty;
        private bool nativeTitleSyncing;
        private bool nativeTitleDirty;
        private readonly Dictionary<string, StorageFile> pendingSavedFiles = new Dictionary<string, StorageFile>(StringComparer.Ordinal);
        private readonly Dictionary<string, List<MenuFlyoutItem>> nativeMenuItems = new Dictionary<string, List<MenuFlyoutItem>>();
        private readonly List<MenuFlyoutSeparator> nativeMenuSeparators = new List<MenuFlyoutSeparator>();
        private readonly Dictionary<string, string> nativeMenuItemIcons = new Dictionary<string, string>(StringComparer.Ordinal);
        private readonly Dictionary<string, string> nativeMenuItemShortcuts = new Dictionary<string, string>(StringComparer.Ordinal);
        private readonly Dictionary<string, AppBarButton> nativeInlineToolbarButtons = new Dictionary<string, AppBarButton>(StringComparer.Ordinal);
        private string outlineJumpLabel = string.Empty;
        private string outlineCopyLabel = string.Empty;
        private string outlineCloseLabel = string.Empty;
        private string inspectorJumpLabel = string.Empty;
        private string inspectorCopyLabel = string.Empty;
        private readonly Dictionary<string, Button> nativeMenuButtons = new Dictionary<string, Button>();
        private readonly Dictionary<string, MenuFlyout> nativeMenuFlyouts = new Dictionary<string, MenuFlyout>();
        private readonly Dictionary<string, MenuFlyoutSubItem> nativeCompactGroups = new Dictionary<string, MenuFlyoutSubItem>();
        private readonly Dictionary<string, ButtonBase> nativeActionButtons = new Dictionary<string, ButtonBase>();
        private readonly Dictionary<string, ButtonBase> navigationButtons = new Dictionary<string, ButtonBase>();
        private readonly Dictionary<string, Button> nativeModeButtons = new Dictionary<string, Button>();
        private MenuFlyout compactMenu;
        private MenuFlyout activeNativeMenu;
        private Button activeMenuAnchorButton;
        private string nativeContextMenuId;
        private bool openingNativeMenu;
        private JsonArray nativeShellShortcuts = new JsonArray();
        private string lastMenuFlyoutKey;
        private Style cachedMenuFlyoutPresenterStyle;
        private Color activePanelColor = ColorFromRgb(0xff, 0xff, 0xff);
        private Color activePanelAltColor = ColorFromRgb(0xfa, 0xfa, 0xfa);
        private Color activeLineColor = ColorFromRgb(0xe5, 0xe5, 0xe5);
        private Color activeLineSoftColor = ColorFromRgb(0xee, 0xee, 0xee);
        private bool activeDarkTheme;
        private TaskCompletionSource<string> nativePaletteCompletion;
        private JsonObject[] nativePaletteCommands = new JsonObject[0];
        private bool nativePaletteSyncing;
        private string nativePaletteCountTemplate = string.Empty;
        private string nativePaletteMatchesTemplate = string.Empty;
        private JsonObject lastOutlineModel;
        private JsonObject lastOutlinePalette;
        private bool lastOutlineDark;
        private string lastOutlineTab;
        private string lastOutlineActiveLine;
        private bool syncingOutlineFilter;
        private readonly SemaphoreSlim nativeDialogGate = new SemaphoreSlim(1, 1);
        private readonly SemaphoreSlim preferenceChanges = new SemaphoreSlim(1, 1);
        private readonly SemaphoreSlim shortcutChanges = new SemaphoreSlim(1, 1);
        private readonly bool mobileDevice = Windows.System.Profile.AnalyticsInfo.VersionInfo.DeviceFamily == "Windows.Mobile";
        private ApplicationView applicationView;
        private InputPane inputPane;
        private UserInteractionMode currentInteractionMode = UserInteractionMode.Mouse;
        private bool currentContinuumDesktop;
        private double inputPaneHeight;
        private bool inputPaneVisible;
        private bool statusBarModelVisible;
        private bool nativeOutlineNarrow;
        private bool inspectorDetailNarrow;
        private JsonObject lastThemePalette;
        private bool lastThemeDark;
        private string lastHostInteractionKey = string.Empty;
        private bool hostInteractionSyncQueued;
        private bool IsTouchInteraction => currentInteractionMode == UserInteractionMode.Touch;
        private bool ShouldAvoidAutoSip => IsTouchInteraction;
        private bool IsCompactPhoneViewport => ActualWidth > 0 && ActualWidth <= 540;
        private bool UseTouchDensity => IsTouchInteraction || (mobileDevice && IsCompactPhoneViewport);
        private int preferencesSession;
        private bool preferencesOpen;
        private bool preferencesClosing;
        private int shortcutsSession;
        private bool shortcutsFromPreferences;
        private bool shortcutsClosing;
        private string inspectorSummaryModel = string.Empty;
        private bool inspectorSummaryNarrow;
        private int productInfoGeneration;
        private string productInfoSession = string.Empty;
        private bool productInfoClosing;
        private bool lastStatusShowWordCount = true;
        private Color activeAccentColor = ColorFromRgb(0x41, 0x83, 0xc4);
        private Color activeAccentInkColor = ColorFromRgb(0xff, 0xff, 0xff);
        private string activeAccentMode = "typelle";
        private SolidColorBrush activeInkBrush = new SolidColorBrush(ColorFromRgb(0x33, 0x33, 0x33));
        private SolidColorBrush activeMutedBrush = new SolidColorBrush(ColorFromRgb(0x77, 0x77, 0x77));
        private UISettings systemUiSettings;
        private AccessibilitySettings systemAccessibilitySettings;
#if DEBUG
        private bool runDebugFileSelfTestOnReady;
        private bool runDebugImageSelfTestOnReady;
#endif

        public MainPage()
        {
            // Register before the SplitViews install their own resize/light-dismiss handlers.
            Window.Current.SizeChanged += OnResizeStarting;
            Window.Current.CoreWindow.PointerPressed += OnResizePointerPressed;
            Window.Current.CoreWindow.KeyDown += OnResizeKeyDown;
            InitializeComponent();
            NavigationSplitView.PaneClosing += OnOverlayClosing;
            NativePreferences.CategoryPane.PaneClosing += OnOverlayClosing;
            StatusBrand.Text = App.ProductName;
            ApplyInitialOverlayTheme();
            ShowLoadingStatus();
#if DEBUG
            // The debugger's single request channel owns a main-thread DispatcherTimer.
            if (Windows.ApplicationModel.Core.CoreApplication.GetCurrentView().IsMain)
                NativeDebugHarness.Attach(EditorWebView);
#endif
            EditorWebView.ScriptNotify += OnEditorScriptNotify;
            EditorWebView.NavigationStarting += OnEditorNavigationStarting;
            EditorWebView.NavigationCompleted += OnEditorNavigationCompleted;
            DataTransferManager.GetForCurrentView().DataRequested += OnShareDataRequested;
        }

        private readonly System.Diagnostics.Stopwatch resizeAge = new System.Diagnostics.Stopwatch();

        private void OnResizeStarting(object sender, WindowSizeChangedEventArgs args)
        {
            resizeAge.Restart();
        }

        private void OnResizePointerPressed(CoreWindow sender, PointerEventArgs args) { resizeAge.Reset(); }
        private void OnResizeKeyDown(CoreWindow sender, KeyEventArgs args) { resizeAge.Reset(); }

        private void OnOverlayClosing(SplitView sender, SplitViewPaneClosingEventArgs args)
        {
            // Windows can request light dismiss both before and after the resize layout pass.
            // An explicit close has already set IsPaneOpen to false and must always win.
            if (!sender.IsPaneOpen) return;
            // A delayed request from overlay mode may arrive after the pane has already docked.
            var docked = sender.DisplayMode == SplitViewDisplayMode.Inline ||
                sender.DisplayMode == SplitViewDisplayMode.CompactInline;
            if (docked || (resizeAge.IsRunning && resizeAge.ElapsedMilliseconds < 180)) args.Cancel = true;
        }

        protected override async void OnNavigatedTo(NavigationEventArgs e)
        {
            base.OnNavigatedTo(e);
            systemNavigation = SystemNavigationManager.GetForCurrentView();
            systemNavigation.BackRequested += OnSystemBackRequested;
            Window.Current.SizeChanged += OnWindowSizeChanged;
            Window.Current.Activated += OnWindowActivated;
            SizeChanged += OnPageSizeChanged;
            applicationView = ApplicationView.GetForCurrentView();
            applicationView.SetDesiredBoundsMode(ApplicationViewBoundsMode.UseVisible);
            applicationView.VisibleBoundsChanged += OnVisibleBoundsChanged;
            inputPane = InputPane.GetForCurrentView();
            inputPane.Showing += OnInputPaneShowing;
            inputPane.Hiding += OnInputPaneHiding;
            systemUiSettings = new UISettings();
            systemUiSettings.ColorValuesChanged += OnSystemColorValuesChanged;
            systemAccessibilitySettings = new AccessibilitySettings();
            systemAccessibilitySettings.HighContrastChanged += OnSystemHighContrastChanged;
            RefreshHostEnvironment(false);
            var document = e.Parameter as App.DocumentWindow;
            pendingActivatedFile = document?.File;
            pendingActivatedToken = document?.Token;
            pendingSharedDocument = document?.Shared;
#if DEBUG
            var launchArguments = e.Parameter as string;
            runDebugFileSelfTestOnReady = !string.IsNullOrWhiteSpace(launchArguments) &&
                launchArguments.IndexOf("debug-file-self-test", StringComparison.OrdinalIgnoreCase) >= 0;
            runDebugImageSelfTestOnReady = !string.IsNullOrWhiteSpace(launchArguments) &&
                launchArguments.IndexOf("debug-image-self-test", StringComparison.OrdinalIgnoreCase) >= 0;
#endif
            await LoadStartupMarkAsync();
            EditorWebView.Navigate(BuildEditorUri(document));
        }

        protected override void OnNavigatedFrom(NavigationEventArgs e)
        {
            StatusProgress.IsActive = false;
            if (systemNavigation != null)
            {
                systemNavigation.BackRequested -= OnSystemBackRequested;
                systemNavigation = null;
            }
            Window.Current.SizeChanged -= OnResizeStarting;
            Window.Current.CoreWindow.PointerPressed -= OnResizePointerPressed;
            Window.Current.CoreWindow.KeyDown -= OnResizeKeyDown;
            Window.Current.SizeChanged -= OnWindowSizeChanged;
            Window.Current.Activated -= OnWindowActivated;
            StopAllEntranceMotions();
            SizeChanged -= OnPageSizeChanged;
            if (applicationView != null)
            {
                applicationView.VisibleBoundsChanged -= OnVisibleBoundsChanged;
                applicationView = null;
            }
            if (inputPane != null)
            {
                inputPane.Showing -= OnInputPaneShowing;
                inputPane.Hiding -= OnInputPaneHiding;
                inputPane = null;
            }
            if (systemUiSettings != null)
            {
                systemUiSettings.ColorValuesChanged -= OnSystemColorValuesChanged;
                systemUiSettings = null;
            }
            if (systemAccessibilitySettings != null)
            {
                systemAccessibilitySettings.HighContrastChanged -= OnSystemHighContrastChanged;
                systemAccessibilitySettings = null;
            }
            inputPaneHeight = 0;
            inputPaneVisible = false;
            UpdateInputPaneInsets();
            base.OnNavigatedFrom(e);
        }

        private async void OnSystemColorValuesChanged(UISettings sender, object args)
        {
            await Dispatcher.RunAsync(CoreDispatcherPriority.Normal, RefreshSystemThemeColors);
        }

        private async void OnSystemHighContrastChanged(AccessibilitySettings sender, object args)
        {
            await Dispatcher.RunAsync(CoreDispatcherPriority.Normal, RefreshSystemThemeColors);
        }

        private async void RefreshSystemThemeColors()
        {
            if (nativeShellReady)
            {
                SyncHostInteractionModeToWebAsync();
                ApplyNativePalette(lastThemeDark, lastThemePalette ?? new JsonObject());
                if (NativeOutlineSidebar.Visibility == Visibility.Visible)
                {
                    nativeOutlineDescription = null;
                    try
                    {
                        var shellState = await InvokeEditorShellAsync("getShellState");
                        if (!string.IsNullOrWhiteSpace(shellState)) ApplyNativeShellState(JsonObject.Parse(shellState));
                    }
                    catch (Exception ex)
                    {
                        System.Diagnostics.Debug.WriteLine("Refresh outline colors: " + ex.Message);
                    }
                }
                if (NativeInspectorSummary.Visibility == Visibility.Visible) NativeInspectorSummary.RefreshPalette();
                if (NativePreferences.Visibility == Visibility.Visible) NativePreferences.RefreshPalette();
                if (NativeShortcuts.Visibility == Visibility.Visible) NativeShortcuts.RefreshPalette();
                if (NativeProductInfo.Visibility == Visibility.Visible) NativeProductInfo.RefreshPalette();
            }
            else
            {
                ApplyInitialOverlayTheme();
            }
        }

        private void OnWindowActivated(object sender, WindowActivatedEventArgs args)
        {
            if (args.WindowActivationState != CoreWindowActivationState.Deactivated && editorReady && nativeShellReady)
                SyncHostInteractionModeToWebAsync();
        }

        private void OnWindowSizeChanged(object sender, WindowSizeChangedEventArgs e)
        {
            RefreshHostEnvironment(true);
        }

        private void OnPageSizeChanged(object sender, SizeChangedEventArgs e)
        {
            RefreshHostEnvironment(true);
        }

        private void OnVisibleBoundsChanged(ApplicationView sender, object args)
        {
            RefreshHostEnvironment(true);
        }

        private void OnInputPaneShowing(InputPane sender, InputPaneVisibilityEventArgs args)
        {
            args.EnsuredFocusedElementInView = true;
            inputPaneHeight = Math.Max(0, args.OccludedRect.Height);
            inputPaneVisible = inputPaneHeight > 0;
            RefreshHostEnvironment(true);
        }

        private void OnInputPaneHiding(InputPane sender, InputPaneVisibilityEventArgs args)
        {
            inputPaneHeight = 0;
            inputPaneVisible = false;
            RefreshHostEnvironment(true);
        }

        private void UpdateInputPaneInsets()
        {
            RootLayout.Margin = new Thickness(0, 0, 0, inputPaneVisible ? inputPaneHeight : 0);
        }

        private void RefreshHostEnvironment(bool notifyWeb)
        {
            var previousInteraction = currentInteractionMode;
            var previousContinuum = currentContinuumDesktop;
            try
            {
                currentInteractionMode = UIViewSettings.GetForCurrentView().UserInteractionMode;
            }
            catch (Exception)
            {
                currentInteractionMode = mobileDevice ? UserInteractionMode.Touch : UserInteractionMode.Mouse;
            }
            currentContinuumDesktop = mobileDevice &&
                currentInteractionMode == UserInteractionMode.Mouse &&
                (ActualWidth <= 0 || ActualWidth > 540);

            UpdateInputPaneInsets();
            ApplyAdaptiveShellDensity();
            UpdateNativeShellLayout();
            UpdateNativeStatusBarLayout();
            UpdateCommandPaletteBounds();

            if (previousInteraction != currentInteractionMode || previousContinuum != currentContinuumDesktop)
            {
                if (lastThemePalette != null || nativeShellReady)
                {
                    ApplyTitleBarPalette(lastThemeDark, lastThemePalette);
                }
                else
                {
                    ApplyInitialOverlayTheme();
                }
            }

            if (notifyWeb && editorReady && nativeShellReady)
            {
                SyncHostInteractionModeToWebAsync();
            }
        }

        private async void SyncHostInteractionModeToWebAsync()
        {
            var animate = ShouldAnimateMotion();
            if (!animate) StopAllEntranceMotions();
            var key = (IsTouchInteraction ? "touch" : "mouse") + "|" +
                (currentContinuumDesktop ? "1" : "0") + "|" +
                (inputPaneVisible ? "1" : "0") + "|" +
                Math.Round(ActualWidth) + "x" + Math.Round(ActualHeight) + "|" +
                Math.Round(inputPaneHeight) + "|" + animate;
            if (key == lastHostInteractionKey) return;
            lastHostInteractionKey = key;
            if (hostInteractionSyncQueued) return;
            hostInteractionSyncQueued = true;
            try
            {
                while (editorReady && nativeShellReady)
                {
                    var currentKey = lastHostInteractionKey;
                    var mode = IsTouchInteraction ? "touch" : "mouse";
                    var continuum = currentContinuumDesktop ? "true" : "false";
                    var sip = inputPaneVisible ? "true" : "false";
                    await InvokeEditorShellAsync("setHostInteractionMode", mode, continuum, sip,
                        Math.Round(ActualWidth).ToString(System.Globalization.CultureInfo.InvariantCulture),
                        ShouldAnimateMotion() ? "true" : "false");
                    if (currentKey == lastHostInteractionKey) break;
                }
            }
            catch (Exception ex)
            {
                lastHostInteractionKey = string.Empty;
                System.Diagnostics.Debug.WriteLine("Host interaction sync: " + ex.Message);
            }
            finally
            {
                hostInteractionSyncQueued = false;
            }
        }

        private void ApplyAdaptiveShellDensity()
        {
            var touch = UseTouchDensity;
            NativeShellGrid.MinHeight = touch ? 48 : 44;
            CompactMenuButton.MinWidth = touch ? 38 : 0;
            CompactMenuButton.MinHeight = touch ? 36 : 0;
            CompactMenuButton.Padding = touch ? new Thickness(10, 8, 10, 8) : new Thickness(9, 5, 9, 5);
            foreach (var actionButton in nativeActionButtons.Values)
            {
                actionButton.MinWidth = touch ? 36 : 0;
                actionButton.MinHeight = touch ? 36 : 0;
                actionButton.Padding = touch ? new Thickness(8, 7, 8, 7) : new Thickness(7, 4, 7, 4);
            }

            NativeStatusBarGrid.MinHeight = touch ? 38 : 30;
            foreach (var button in navigationButtons.Values) button.Height = touch ? 48 : 44;
            foreach (var modeButton in nativeModeButtons.Values)
            {
                modeButton.Height = touch ? 28 : 22;
            }

            NativeOutlineHeaderGrid.Height = touch ? 42 : 36;
            NativeOutlineTab.Height = touch ? 42 : 36;
            NativeBlocksTab.Height = touch ? 42 : 36;
            NativeOutlineClose.MinWidth = touch ? 38 : 28;
            NativeOutlineClose.MinHeight = touch ? 38 : 28;

            InspectorDetailHeaderGrid.Height = touch ? 42 : 36;
            InspectorDetailClose.MinWidth = touch ? 38 : 28;
            InspectorDetailClose.MinHeight = touch ? 38 : 28;
            InspectorFind.MinHeight = touch ? 38 : 30;
            InspectorReplace.MinHeight = touch ? 38 : 30;
            InspectorMatchCase.MinWidth = touch ? 38 : 32;
            InspectorWholeWord.MinWidth = touch ? 38 : 32;
            InspectorRegex.MinWidth = touch ? 38 : 32;
            InspectorMatchCase.MinHeight = touch ? 36 : 28;
            InspectorWholeWord.MinHeight = touch ? 36 : 28;
            InspectorRegex.MinHeight = touch ? 36 : 28;
            InspectorPrev.MinHeight = touch ? 38 : 28;
            InspectorNext.MinHeight = touch ? 38 : 28;
            InspectorReplaceOne.MinHeight = touch ? 38 : 28;
            InspectorReplaceAll.MinHeight = touch ? 38 : 28;

            NativeInspectorSummary.SetTouchDensity(touch);
            NativePreferences.SetTouchDensity(touch);
            NativeShortcuts.SetTouchDensity(touch);
            NativeProductInfo.SetTouchDensity(touch);
            ApplyNativeMenuItemsChrome();
        }

        private async void OnSystemBackRequested(object sender, BackRequestedEventArgs e)
        {
            if (e.Handled || nativeDialogGate.CurrentCount == 0) return;
            if (NativeCommandPaletteOverlay.Visibility == Visibility.Visible)
            {
                e.Handled = true;
                CompleteNativeCommandPalette(string.Empty);
                return;
            }
            if (activeNativeMenu != null)
            {
                e.Handled = true;
                activeNativeMenu.Hide();
                return;
            }
            if (shortcutsClosing || NativeShortcuts.Visibility == Visibility.Visible)
            {
                e.Handled = true;
                if (!shortcutsClosing) NativeShortcuts.RequestBack();
                return;
            }
            if (productInfoClosing || NativeProductInfo.Visibility == Visibility.Visible)
            {
                e.Handled = true;
                if (!productInfoClosing) NativeProductInfo.RequestBack();
                return;
            }
            if (NativePreferences.Visibility == Visibility.Visible)
            {
                e.Handled = true;
                if (!preferencesClosing && !NativePreferences.TryDismissDropDown()) NativePreferences.RequestClose();
                return;
            }
            if (nativeShellReady && inspectorDetailNarrow && NativeInspectorDetail.Visibility == Visibility.Visible)
            {
                e.Handled = true;
                await RunInspectorDetailAsync("close");
                return;
            }
            if (nativeShellReady && inspectorSummaryNarrow && NativeInspectorSummary.Visibility == Visibility.Visible)
            {
                e.Handled = true;
                NativeInspectorSummary.RequestBack();
                return;
            }
            if (nativeShellReady && nativeOutlineNarrow && NativeOutlineSidebar.Visibility == Visibility.Visible)
            {
                e.Handled = true;
                try { await InvokeEditorShellAsync("closeNativeOutline"); }
                catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Close native outline back: " + ex.Message); }
                return;
            }
            if (!nativeShellReady || webModalBackTarget.Length == 0) return;

            // The OS reads Handled when the event returns. Use the last reported
            // overlay instance and let the WebView recheck it before dismissing.
            e.Handled = true;
            if (webModalBackPending) return;
            var target = webModalBackTarget;
            webModalBackPending = true;
            try
            {
                var next = await InvokeEditorShellAsync("dismissWebModal", target);
                if (systemNavigation != null && webModalBackTarget == target) webModalBackTarget = next ?? string.Empty;
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Dismiss web modal: " + ex.Message); }
            finally { webModalBackPending = false; }
        }

        // PIT-012: ms-appx-web responses get pinned by the WebView cache, so the
        // unversioned index.html URL can serve stale assets across deploys.
        // deploy-www.py writes www/version.txt with the current stamp; threading
        // it into the query forces a fresh HTML (and thus fresh stamped assets).
        private static System.Uri BuildEditorUri(App.DocumentWindow document)
        {
            var query = "?v=" + ReadVersionToken() + "&multiWindow=1";
            if (document != null) query += "&documentWindow=" + document.Id;
            if (document != null && document.ImportDraft) query += "&importDraft=1";
            return new System.Uri("ms-appx-web:///www/index.html" + query);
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
            ShowLoadingStatus();
        }

        private async void OnEditorNavigationCompleted(WebView sender, WebViewNavigationCompletedEventArgs args)
        {
            editorReady = false;

            if (!args.IsSuccess)
            {
                ShowStartupFailure("WebView navigation failed: " + args.WebErrorStatus);
                return;
            }

            var readinessError = await WaitForEditorReadyAsync();
            if (!string.IsNullOrEmpty(readinessError))
            {
                ShowStartupFailure("WebView content did not initialize: " + readinessError);
                return;
            }

            editorReady = true;
            await InitializeNativeShellAsync();
            DismissLoadingStatus();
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
                    ShowStatus("Native bridge received invalid JSON from WebView.");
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
#if DEBUG
                        responsePayload["debugFileSelfTest"] = JsonValue.CreateBooleanValue(true);
#endif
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
                    case "showNativeCommandPalette":
                        responsePayload = await ShowNativeCommandPaletteAsync(payload);
                        break;
                    case "showNativeShortcuts":
                        responsePayload = new JsonObject { ["shown"] = JsonValue.CreateBooleanValue(ShowNativeShortcuts(payload)) };
                        break;
                    case "refreshNativeShortcuts":
                        await UpdateNativeShortcutsAsync("getShortcutsState");
                        responsePayload = CreateReadyResponse();
                        break;
                    case "focusNativeInspectorDetail":
                        ApplyNativeShellState(JsonObject.Parse(await InvokeEditorShellAsync("getShellState")));
                        var field = GetString(payload, "field");
                        if (field == "references") (InspectorReferences.Children.FirstOrDefault() as Control ?? InspectorRecent).Focus(FocusState.Keyboard);
                        else
                        {
                            var box = field == "replace" ? InspectorReplace : InspectorFind;
                            box.Focus(FocusState.Keyboard);
                            box.SelectAll();
                        }
                        responsePayload = CreateReadyResponse();
                        break;
                    case "focusNativeInspectorSummary":
                        await FocusNativeInspectorSummaryAsync();
                        responsePayload = CreateReadyResponse();
                        break;
                    case "showNativeProductInfo":
                        responsePayload = new JsonObject { ["shown"] = JsonValue.CreateBooleanValue(ShowNativeProductInfo(payload)) };
                        break;
                    case "updateNativeProductInfo":
                        UpdateNativeProductInfo(payload);
                        responsePayload = CreateReadyResponse();
                        break;
                    case "newDocumentWindow":
                        var window = new App.DocumentWindow();
                        var draftId = GetString(payload, "draftId");
                        Guid parsedId;
                        if (!string.IsNullOrEmpty(draftId))
                        {
                            if (!Guid.TryParseExact(draftId, "N", out parsedId)) throw new ArgumentException("Invalid draft identifier.");
                            window.Id = parsedId.ToString("N");
                        }
                        else if (payload.ContainsKey("markdown"))
                        {
                            window.ImportDraft = GetBoolean(payload, "importDraft");
                            window.Shared = new App.PendingSharedDocument
                            {
                                FileName = GetString(payload, "fileName"),
                                Markdown = GetString(payload, "markdown")
                            };
                        }
                        await App.ShowDocumentWindowAsync(window);
                        responsePayload = CreateReadyResponse();
                        break;
                    case "openMarkdown":
                        responsePayload = await OpenMarkdownAsync();
                        break;
                    case "openRecentMarkdown":
                        responsePayload = await OpenRecentMarkdownAsync(GetString(payload, "token"), GetBoolean(payload, "newWindow"));
                        break;
                    case "reloadCurrentMarkdown":
                        responsePayload = ReloadCurrentMarkdown();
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
                    case "updateNativeInlineToolbar":
                        responsePayload = UpdateNativeInlineToolbar(payload);
                        break;
                    case "revealCurrentFile":
                        responsePayload = await RevealCurrentFileAsync();
                        break;
                    case "getCurrentFilePath":
                        responsePayload = GetCurrentFilePath();
                        break;
                    case "pickDocumentImage":
                        responsePayload = await PickDocumentImageAsync();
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
                            App.GetProductString("BackupFileType"),
                            new[] { ".json" },
                            "backup");
                        break;
                    case "saveBackup":
                        responsePayload = await SaveTextAsync(
                            GetString(payload, "title"),
                            GetString(payload, "backup"),
                            ".json",
                            App.GetProductString("BackupFileType"),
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
                    ShowStatus("Native bridge failed before a response id was available: " + ex.Message);
                    return;
                }

                try
                {
                    await SendBridgeResponseAsync(id, false, null, ex.Message);
                }
                catch (Exception responseEx)
                {
                    ShowStatus("Native bridge response failed: " + responseEx.Message);
                }
            }
        }

        private void ApplyInitialOverlayTheme()
        {
            var dark = Application.Current.RequestedTheme == ApplicationTheme.Dark;
            var uiSettings = new UISettings();
            var highContrast = new AccessibilitySettings().HighContrast;
            try
            {
                var bgColor = uiSettings.GetColorValue(UIColorType.Background);
                dark = (bgColor.R + bgColor.G + bgColor.B) < 384;
            }
            catch (Exception)
            {
                // Fall back to Application.RequestedTheme when UISettings is unavailable.
            }

            var background = dark ? ColorFromRgb(0x1f, 0x1f, 0x1f) : ColorFromRgb(0xff, 0xff, 0xff);
            var ink = dark ? ColorFromRgb(0xf2, 0xf2, 0xf2) : ColorFromRgb(0x1f, 0x1f, 0x1f);
            var muted = dark ? ColorFromRgb(0xa6, 0xa6, 0xa6) : ColorFromRgb(0x66, 0x66, 0x66);
            var accent = dark ? ColorFromRgb(0x4e, 0x9a, 0xcf) : ColorFromRgb(0x00, 0x78, 0xd7);
            try
            {
                accent = uiSettings.GetColorValue(UIColorType.Accent);
            }
            catch (Exception)
            {
                // Fall back to neutral Win10 blue when UIColorType.Accent is unavailable.
            }
            if (highContrast)
            {
                background = uiSettings.UIElementColor(UIElementType.Window);
                ink = muted = accent = uiSettings.UIElementColor(UIElementType.WindowText);
                ApplyMobileStatusBarPalette(dark, null, true);
            }
            else
            {
                ApplyTitleBarPalette(dark, null);
            }

            StatusOverlay.Background = new SolidColorBrush(background);
            StatusBrand.Foreground = StatusTitle.Foreground = new SolidColorBrush(ink);
            StatusText.Foreground = StatusDetails.Foreground = new SolidColorBrush(muted);
            StatusProgress.Foreground = new SolidColorBrush(accent);
            if (dark || highContrast)
            {
                StatusMarkPlate.Background = new SolidColorBrush(ColorFromRgb(0xf2, 0xf2, 0xf2));
            }
            else
            {
                StatusMarkPlate.Background = new SolidColorBrush(Colors.Transparent);
            }
        }

        private bool ShouldAnimateMotion()
        {
            try
            {
                return !(systemAccessibilitySettings ?? new AccessibilitySettings()).HighContrast &&
                    (systemUiSettings ?? new UISettings()).AnimationsEnabled;
            }
            catch (Exception)
            {
                return false;
            }
        }

        private void StopEntranceMotion(UIElement element)
        {
            Storyboard motion;
            if (!entranceMotions.TryGetValue(element, out motion)) return;
            entranceMotions.Remove(element);
            motion.Stop();
        }

        private void StopAllEntranceMotions()
        {
            foreach (var element in entranceMotions.Keys.ToArray()) StopEntranceMotion(element);
        }

        private void PlayEntranceMotion(UIElement element, TranslateTransform transform, double fromX, double fromY)
        {
            StopEntranceMotion(element);
            if (!ShouldAnimateMotion()) return;

            // The base XAML state is already visible and unshifted. Never hold animated values on close.
            var motion = new Storyboard { FillBehavior = FillBehavior.Stop };
            AddEntranceTrack(motion, element, "Opacity", 0, 1);
            if (fromX != 0) AddEntranceTrack(motion, transform, "X", fromX, 0);
            if (fromY != 0) AddEntranceTrack(motion, transform, "Y", fromY, 0);
            entranceMotions[element] = motion;
            motion.Completed += (sender, args) =>
            {
                Storyboard active;
                if (entranceMotions.TryGetValue(element, out active) && active == motion)
                    entranceMotions.Remove(element);
            };
            motion.Begin();
        }

        private static void AddEntranceTrack(Storyboard motion, DependencyObject target, string property, double from, double to)
        {
            var track = new DoubleAnimation
            {
                From = from,
                To = to,
                Duration = new Duration(TimeSpan.FromMilliseconds(120)),
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
            };
            Storyboard.SetTarget(track, target);
            Storyboard.SetTargetProperty(track, property);
            motion.Children.Add(track);
        }

        private void ResetNativeShell()
        {
            StopAllEntranceMotions();
            nativeShellReady = false;
            webModalBackTarget = string.Empty;
            nativeContextMenuId = null;
            nativeTitleSyncing = false;
            nativeTitleDirty = false;
            pendingSavedFiles.Clear();
            ResetNativeShortcuts();
            ResetNativeProductInfo();
            ResetNativePreferences();
            CompleteNativeCommandPalette(string.Empty);
            inspectorSummaryModel = string.Empty;
            inspectorSummaryNarrow = false;
            inspectorDetailNarrow = false;
            nativeOutlineNarrow = false;
            statusBarModelVisible = false;
            lastHostInteractionKey = string.Empty;
            inspectorReferencesDescription = null;
            NativeInspectorDetail.Visibility = Visibility.Collapsed;
            NativeOutlineSidebar.Visibility = Visibility.Collapsed;
            NativeOutlineScrim.Visibility = Visibility.Collapsed;
            NavigationPane.Visibility = Visibility.Collapsed;
            NavigationSplitView.IsPaneOpen = false;
            NavigationSplitView.CompactPaneLength = 0;
            nativeOutlineDescription = null;
            NativeInspectorSummary.Visibility = Visibility.Collapsed;
            NativeInspectorScrim.Visibility = Visibility.Collapsed;
            if (activeNativeMenu != null) activeNativeMenu.Hide();
            activeNativeMenu = null;
            SetActiveMenuAnchor(null);
            lastOutlineModel = null;
            lastOutlinePalette = null;
            lastOutlineTab = null;
            lastOutlineActiveLine = null;
            syncingOutlineFilter = true;
            try { NativeOutlineFilter.Text = string.Empty; }
            finally { syncingOutlineFilter = false; }
            NativeOutlineFilterBorder.Visibility = Visibility.Collapsed;
            NativeOutlineEmptyState.Visibility = Visibility.Collapsed;
            nativePaletteCountTemplate = string.Empty;
            nativePaletteMatchesTemplate = string.Empty;
            NativeShell.Visibility = Visibility.Collapsed;
            NativeStatusBar.Visibility = Visibility.Collapsed;
            NativeMenus.Children.Clear();
            NativeQuickActions.Children.Clear();
            NavigationToggleSlot.Children.Clear();
            NavigationActions.Children.Clear();
            NavigationFooter.Children.Clear();
            NativeModeSwitch.Children.Clear();
            nativeMenuItems.Clear();
            nativeMenuSeparators.Clear();
            nativeMenuItemIcons.Clear();
            nativeMenuItemShortcuts.Clear();
            nativeInlineToolbarButtons.Clear();
            NativeInlineToolbarButtons.Children.Clear();
            NativeInlineToolbar.Visibility = Visibility.Collapsed;
            outlineJumpLabel = string.Empty;
            outlineCopyLabel = string.Empty;
            outlineCloseLabel = string.Empty;
            inspectorJumpLabel = string.Empty;
            inspectorCopyLabel = string.Empty;
            nativeMenuButtons.Clear();
            nativeMenuFlyouts.Clear();
            nativeCompactGroups.Clear();
            nativeActionButtons.Clear();
            navigationButtons.Clear();
            nativeModeButtons.Clear();
            compactMenu = null;
            lastMenuFlyoutKey = null;
            cachedMenuFlyoutPresenterStyle = null;
        }

        private async Task<JsonObject> ShowNativeCommandPaletteAsync(JsonObject model)
        {
            if (!nativeShellReady)
                return new JsonObject { ["shown"] = JsonValue.CreateBooleanValue(false) };

            if (nativePaletteCompletion != null) CompleteNativeCommandPalette(string.Empty);
            if (activeNativeMenu != null) activeNativeMenu.Hide();
            NativeInlineToolbar.Visibility = Visibility.Collapsed;

            var highContrast = new AccessibilitySettings().HighContrast;
            var cardBg = new SolidColorBrush(activePanelColor);
            var headerBg = new SolidColorBrush(activePanelAltColor);
            var borderBrush = new SolidColorBrush(activeLineColor);
            var headerBorder = new SolidColorBrush(activeLineSoftColor);
            var frameBrush = new SolidColorBrush(activeDarkTheme
                ? Color.FromArgb(0x99, 0x00, 0x00, 0x00)
                : Color.FromArgb(0x2E, 0x00, 0x00, 0x00));
            var ink = activeInkBrush;
            var muted = activeMutedBrush;
            if (highContrast)
            {
                var uiSettings = new UISettings();
                var window = uiSettings.UIElementColor(UIElementType.Window);
                var windowText = uiSettings.UIElementColor(UIElementType.WindowText);
                cardBg = headerBg = new SolidColorBrush(window);
                ink = muted = borderBrush = headerBorder = frameBrush = new SolidColorBrush(windowText);
            }

            NativeCommandPaletteOverlay.RequestedTheme = activeDarkTheme ? ElementTheme.Dark : ElementTheme.Light;
            NativeCommandPaletteFrame.BorderBrush = frameBrush;
            NativeCommandPaletteCard.Background = cardBg;
            NativeCommandPaletteCard.BorderBrush = borderBrush;
            NativeCommandPaletteHeader.Background = headerBg;
            NativeCommandPaletteHeader.BorderBrush = borderBrush;
            NativeCommandPaletteFooter.Background = headerBg;
            NativeCommandPaletteFooter.BorderBrush = borderBrush;
            NativeCommandPaletteSearch.Background = cardBg;
            NativeCommandPaletteSearch.BorderBrush = borderBrush;
            NativeCommandPaletteSearch.Foreground = ink;
            NativeCommandPaletteSearchIcon.Foreground = muted;
            NativeCommandPaletteCloseIcon.Foreground = muted;
            NativeCommandPaletteEmpty.Foreground = muted;
            NativeCommandPaletteCount.Foreground = muted;
            NativeCommandPaletteHint.Foreground = muted;

            nativePaletteCommands = model.GetNamedArray("items", new JsonArray())
                .Select(value => value.GetObject()).ToArray();
            NativeCommandPaletteSearch.PlaceholderText = GetString(model, "placeholder");
            AutomationProperties.SetName(NativeCommandPaletteSearch, NativeCommandPaletteSearch.PlaceholderText);
            var closeLabel = GetString(model, "close");
            AutomationProperties.SetName(NativeCommandPaletteClose, closeLabel);
            ToolTipService.SetToolTip(NativeCommandPaletteClose, closeLabel);
            NativeCommandPaletteEmpty.Text = GetString(model, "empty");
            NativeCommandPaletteHint.Text = GetString(model, "hint");
            nativePaletteCountTemplate = GetString(model, "countTemplate");
            nativePaletteMatchesTemplate = GetString(model, "matchesTemplate");

            nativePaletteSyncing = true;
            try { NativeCommandPaletteSearch.Text = string.Empty; }
            finally { nativePaletteSyncing = false; }
            RefreshNativeCommandPalette();
            UpdateCommandPaletteBounds();

            var tcs = new TaskCompletionSource<string>();
            nativePaletteCompletion = tcs;
            NativeCommandPaletteOverlay.Visibility = Visibility.Visible;
            PlayEntranceMotion(NativeCommandPaletteFrame, NativeCommandPaletteTransform, 0, -10);
            NativeCommandPaletteSearch.Focus(FocusState.Keyboard);

            var selection = await tcs.Task;
            if (!ShouldAvoidAutoSip) EditorWebView.Focus(FocusState.Programmatic);
            return new JsonObject
            {
                ["shown"] = JsonValue.CreateBooleanValue(true),
                ["command"] = JsonValue.CreateStringValue(selection ?? string.Empty)
            };
        }

        private void UpdateCommandPaletteBounds()
        {
            var width = ActualWidth;
            var availableHeight = ActualHeight > 0 ? Math.Max(0, ActualHeight - (inputPaneVisible ? inputPaneHeight : 0)) : 700;
            var compact = (width > 0 && width <= 540) || availableHeight < 400;
            NativeCommandPaletteFrame.Margin = compact ? new Thickness(8, 8, 8, 8) : new Thickness(20, 44, 20, 24);
            NativeCommandPaletteHeader.Padding = compact ? new Thickness(8, 8, 8, 8) : new Thickness(12, 9, 12, 9);
            NativeCommandPaletteFooter.Padding = compact ? new Thickness(10, 5, 10, 5) : new Thickness(12, 6, 12, 6);
            NativeCommandPaletteHint.Visibility = (width > 0 && width < 460) ? Visibility.Collapsed : Visibility.Visible;
            NativeCommandPaletteFooter.Visibility = availableHeight < 190 ? Visibility.Collapsed : Visibility.Visible;
            NativeCommandPaletteList.MaxHeight = Math.Max(0, Math.Min(408, availableHeight - (compact ? 80 : 128)));
        }

        private void RefreshNativeCommandPalette()
        {
            var highContrast = new AccessibilitySettings().HighContrast;
            var badgeBg = new SolidColorBrush(activePanelAltColor);
            var badgeBorder = new SolidColorBrush(activeLineColor);
            var ink = activeInkBrush;
            var muted = activeMutedBrush;
            var highlightBrush = new SolidColorBrush(activeAccentColor);
            if (highContrast)
            {
                var uiSettings = new UISettings();
                var windowColor = uiSettings.UIElementColor(UIElementType.Window);
                var windowText = uiSettings.UIElementColor(UIElementType.WindowText);
                badgeBg = new SolidColorBrush(windowColor);
                ink = muted = badgeBorder = new SolidColorBrush(windowText);
                highlightBrush = new SolidColorBrush(uiSettings.UIElementColor(UIElementType.Highlight));
            }

            var query = NativeCommandPaletteSearch.Text.Trim().ToLowerInvariant();
            NativeCommandPaletteList.Items.Clear();
            var consolas = new FontFamily("Consolas");
            var mdl2 = new FontFamily("Segoe MDL2 Assets");
            var touch = UseTouchDensity;
            var hideKeycap = touch && ActualWidth > 0 && ActualWidth <= 480;
            var totalCount = nativePaletteCommands.Length;
            foreach (var command in nativePaletteCommands.Where(item => string.IsNullOrEmpty(query) ||
                GetString(item, "search").Contains(query)))
            {
                var labelText = GetString(command, "label");
                var groupText = GetString(command, "group");
                var iconGlyph = GetString(command, "icon");
                var shortcutText = GetString(command, "shortcut");

                var row = new Grid
                {
                    Tag = GetString(command, "id"),
                    Padding = touch ? new Thickness(12, 10, 20, 10) : new Thickness(14, 7, 24, 7)
                };
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(24) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

                var iconBlock = new FontIcon
                {
                    FontFamily = mdl2,
                    Glyph = string.IsNullOrEmpty(iconGlyph) ? "\uE756" : iconGlyph,
                    FontSize = 14,
                    Foreground = muted,
                    HorizontalAlignment = HorizontalAlignment.Left,
                    VerticalAlignment = VerticalAlignment.Center
                };
                row.Children.Add(iconBlock);

                var labelBlock = new TextBlock
                {
                    FontSize = touch ? 14 : 13,
                    Foreground = ink,
                    TextTrimming = TextTrimming.CharacterEllipsis,
                    VerticalAlignment = VerticalAlignment.Center
                };
                PopulateHighlightedInlines(labelBlock, labelText, query, ink, highlightBrush);
                Grid.SetColumn(labelBlock, 1);
                row.Children.Add(labelBlock);

                if (!string.IsNullOrEmpty(groupText))
                {
                    var groupBlock = new TextBlock
                    {
                        Text = groupText,
                        FontSize = 11,
                        Foreground = muted,
                        Opacity = 0.85,
                        Margin = new Thickness(12, 0, 0, 0),
                        VerticalAlignment = VerticalAlignment.Center
                    };
                    Grid.SetColumn(groupBlock, 2);
                    row.Children.Add(groupBlock);
                }

                if (!string.IsNullOrEmpty(shortcutText) && !hideKeycap)
                {
                    var keycap = new Border
                    {
                        Background = badgeBg,
                        BorderBrush = badgeBorder,
                        BorderThickness = new Thickness(1),
                        Padding = new Thickness(7, 2, 7, 2),
                        Margin = new Thickness(10, 0, 0, 0),
                        VerticalAlignment = VerticalAlignment.Center,
                        Child = new TextBlock
                        {
                            Text = shortcutText,
                            FontFamily = consolas,
                            FontSize = 11,
                            Foreground = ink
                        }
                    };
                    Grid.SetColumn(keycap, 3);
                    row.Children.Add(keycap);
                }

                var aria = string.Join(" ", new[] { labelText, groupText, shortcutText }.Where(v => !string.IsNullOrEmpty(v)));
                AutomationProperties.SetName(row, aria);
                ToolTipService.SetToolTip(row, labelText);
                NativeCommandPaletteList.Items.Add(row);
            }

            var matchCount = NativeCommandPaletteList.Items.Count;
            if (string.IsNullOrEmpty(query))
            {
                NativeCommandPaletteCount.Text = string.IsNullOrEmpty(nativePaletteCountTemplate)
                    ? matchCount.ToString()
                    : nativePaletteCountTemplate.Replace("{n}", matchCount.ToString());
            }
            else
            {
                NativeCommandPaletteCount.Text = string.IsNullOrEmpty(nativePaletteMatchesTemplate)
                    ? matchCount + " / " + totalCount
                    : nativePaletteMatchesTemplate.Replace("{n}", matchCount.ToString()).Replace("{total}", totalCount.ToString());
            }

            NativeCommandPaletteList.SelectedIndex = matchCount == 0 ? -1 : 0;
            NativeCommandPaletteEmpty.Visibility = matchCount == 0 ? Visibility.Visible : Visibility.Collapsed;
        }

        private static void PopulateHighlightedInlines(TextBlock target, string text, string query, Brush normalBrush, Brush highlightBrush)
        {
            target.Inlines.Clear();
            if (string.IsNullOrEmpty(text)) return;
            if (string.IsNullOrWhiteSpace(query))
            {
                target.Inlines.Add(new Run { Text = text, Foreground = normalBrush });
                return;
            }

            var ranges = new List<KeyValuePair<int, int>>();
            var directIdx = text.IndexOf(query, StringComparison.OrdinalIgnoreCase);
            if (directIdx >= 0)
            {
                ranges.Add(new KeyValuePair<int, int>(directIdx, directIdx + query.Length));
            }
            else
            {
                var tokens = query.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
                foreach (var token in tokens)
                {
                    var pos = 0;
                    while (pos < text.Length)
                    {
                        var idx = text.IndexOf(token, pos, StringComparison.OrdinalIgnoreCase);
                        if (idx < 0) break;
                        ranges.Add(new KeyValuePair<int, int>(idx, idx + token.Length));
                        pos = idx + token.Length;
                    }
                }
            }

            if (ranges.Count == 0)
            {
                target.Inlines.Add(new Run { Text = text, Foreground = normalBrush });
                return;
            }

            ranges.Sort((a, b) => a.Key != b.Key ? a.Key.CompareTo(b.Key) : a.Value.CompareTo(b.Value));
            var merged = new List<KeyValuePair<int, int>>();
            foreach (var range in ranges)
            {
                if (merged.Count == 0 || range.Key > merged[merged.Count - 1].Value)
                {
                    merged.Add(range);
                }
                else if (range.Value > merged[merged.Count - 1].Value)
                {
                    merged[merged.Count - 1] = new KeyValuePair<int, int>(merged[merged.Count - 1].Key, range.Value);
                }
            }

            var cursor = 0;
            foreach (var span in merged)
            {
                if (span.Key > cursor)
                {
                    target.Inlines.Add(new Run
                    {
                        Text = text.Substring(cursor, span.Key - cursor),
                        Foreground = normalBrush
                    });
                }
                target.Inlines.Add(new Run
                {
                    Text = text.Substring(span.Key, span.Value - span.Key),
                    FontWeight = FontWeights.SemiBold,
                    Foreground = highlightBrush
                });
                cursor = span.Value;
            }
            if (cursor < text.Length)
            {
                target.Inlines.Add(new Run
                {
                    Text = text.Substring(cursor),
                    Foreground = normalBrush
                });
            }
        }

        private void CompleteNativeCommandPalette(string commandId)
        {
            var tcs = nativePaletteCompletion;
            nativePaletteCompletion = null;
            nativePaletteCommands = new JsonObject[0];
            StopEntranceMotion(NativeCommandPaletteFrame);
            NativeCommandPaletteOverlay.Visibility = Visibility.Collapsed;
            NativeCommandPaletteList.Items.Clear();
            if (tcs != null) tcs.TrySetResult(commandId ?? string.Empty);
        }

        private void ActivateNativePaletteItem(object item)
        {
            var row = item as FrameworkElement;
            if (row == null) return;
            CompleteNativeCommandPalette(row.Tag as string);
        }

        private void OnNativePaletteSearchTextChanged(object sender, TextChangedEventArgs e)
        {
            if (!nativePaletteSyncing && NativeCommandPaletteOverlay.Visibility == Visibility.Visible)
                RefreshNativeCommandPalette();
        }

        private void OnNativePaletteSearchKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Key == VirtualKey.Escape)
            {
                e.Handled = true;
                CompleteNativeCommandPalette(string.Empty);
                return;
            }
            if (e.Key == VirtualKey.Enter)
            {
                e.Handled = true;
                ActivateNativePaletteItem(NativeCommandPaletteList.SelectedItem);
                return;
            }
            if ((e.Key != VirtualKey.Up && e.Key != VirtualKey.Down) || NativeCommandPaletteList.Items.Count == 0) return;
            e.Handled = true;
            var step = e.Key == VirtualKey.Up ? -1 : 1;
            var next = Math.Max(0, Math.Min(NativeCommandPaletteList.Items.Count - 1, NativeCommandPaletteList.SelectedIndex + step));
            NativeCommandPaletteList.SelectedIndex = next;
            NativeCommandPaletteList.ScrollIntoView(NativeCommandPaletteList.SelectedItem);
        }

        private void OnNativePaletteListKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Key == VirtualKey.Escape)
            {
                e.Handled = true;
                CompleteNativeCommandPalette(string.Empty);
            }
            else if (e.Key == VirtualKey.Enter)
            {
                e.Handled = true;
                ActivateNativePaletteItem(NativeCommandPaletteList.SelectedItem);
            }
        }

        private void OnNativePaletteKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Key == VirtualKey.Escape)
            {
                e.Handled = true;
                CompleteNativeCommandPalette(string.Empty);
            }
            else if (e.Key == VirtualKey.K &&
                (Window.Current.CoreWindow.GetKeyState(VirtualKey.Control) & CoreVirtualKeyStates.Down) != 0)
            {
                e.Handled = true;
                CompleteNativeCommandPalette(string.Empty);
            }
        }

        private void OnNativePaletteItemClick(object sender, ItemClickEventArgs e)
        {
            ActivateNativePaletteItem(e.ClickedItem);
        }

        private void OnNativePaletteCloseClick(object sender, RoutedEventArgs e)
        {
            CompleteNativeCommandPalette(string.Empty);
        }

        private void OnNativePaletteBackdropTapped(object sender, TappedRoutedEventArgs e)
        {
            CompleteNativeCommandPalette(string.Empty);
        }

        private void OnNativePaletteCardTapped(object sender, TappedRoutedEventArgs e)
        {
            e.Handled = true;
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
                if (await InvokeEditorShellAsync("setShellEnabled", "true", "true", "true", "true", "true", "true", "true") != "true") return;
                nativeShellReady = true;
                NativeShell.Visibility = Visibility.Visible;
                RefreshHostEnvironment(true);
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
            if (!nativeShellReady || preferencesOpen || shortcutsClosing || NativeShortcuts.Visibility == Visibility.Visible ||
                productInfoSession.Length != 0 || model.GetNamedNumber("version", 0) != 1) return false;
            NativePreferences.Open(model);
            if (activeNativeMenu != null) activeNativeMenu.Hide();
            NativeInlineToolbar.Visibility = Visibility.Collapsed;
            preferencesSession++;
            preferencesOpen = true;
            NativePreferences.Visibility = Visibility.Visible;
            EditorWorkspace.Visibility = Visibility.Collapsed;
            NativePreferences.FocusInitialControl(!ShouldAvoidAutoSip);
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
            if (!preferencesOpen || preferencesClosing || NativeShortcuts.Visibility == Visibility.Visible) return;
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
                if (ShouldAvoidAutoSip)
                {
                    // Leave the editor ready for a tap without opening its input pane.
                    ButtonBase settingsButton;
                    if (navigationButtons.TryGetValue("command:settings", out settingsButton))
                        settingsButton.Focus(FocusState.Programmatic);
                    else if (CompactMenuButton.Visibility == Visibility.Visible)
                        CompactMenuButton.Focus(FocusState.Programmatic);
                }
                else EditorWebView.Focus(FocusState.Programmatic);
                await InvokeEditorShellAsync("closePreferences", ShouldAvoidAutoSip ? "false" : "true");
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Close native preferences: " + ex.Message); }
            finally { preferenceChanges.Release(); }
        }

        private bool ShowNativeShortcuts(JsonObject model)
        {
            if (!nativeShellReady || shortcutsClosing || NativeShortcuts.Visibility == Visibility.Visible ||
                productInfoSession.Length != 0 || model.GetNamedNumber("version", 0) != 1) return false;

            var fromPreferences = GetBoolean(model, "fromPreferences");
            if (fromPreferences != preferencesOpen || preferencesClosing ||
                (fromPreferences && NativePreferences.Visibility != Visibility.Visible)) return false;

            NativeShortcuts.Open(model);
            if (activeNativeMenu != null) activeNativeMenu.Hide();
            NativeInlineToolbar.Visibility = Visibility.Collapsed;
            shortcutsSession++;
            shortcutsFromPreferences = fromPreferences;
            NativeShortcuts.Visibility = Visibility.Visible;
            NativePreferences.Visibility = Visibility.Collapsed;
            EditorWorkspace.Visibility = Visibility.Collapsed;
            NativeShortcuts.FocusInitialControl();
            return true;
        }

        private void ResetNativeShortcuts()
        {
            shortcutsSession++;
            shortcutsClosing = false;
            shortcutsFromPreferences = false;
            NativeShortcuts.Visibility = Visibility.Collapsed;
        }

        private async Task UpdateNativeShortcutsAsync(string command, params string[] arguments)
        {
            if (NativeShortcuts.Visibility != Visibility.Visible || shortcutsClosing) return;
            var session = shortcutsSession;
            await shortcutChanges.WaitAsync();
            try
            {
                if (session != shortcutsSession) return;
                var response = await InvokeEditorShellAsync(command, arguments);
                if (response == "false" && command != "getShortcutsState")
                    response = await InvokeEditorShellAsync("getShortcutsState");
                JsonObject model;
                if (session == shortcutsSession && !shortcutsClosing && JsonObject.TryParse(response, out model))
                    NativeShortcuts.ApplyModel(model);
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Native shortcuts update: " + ex.Message); }
            finally { shortcutChanges.Release(); }
        }

        private async void OnNativeShortcutChanged(object sender, ShortcutChangeEventArgs e)
        {
            await UpdateNativeShortcutsAsync("changeShortcut", e.Id, e.Shortcut);
        }

        private async void OnNativeShortcutsReset(object sender, EventArgs e)
        {
            await UpdateNativeShortcutsAsync("resetShortcuts");
        }

        private async void OnNativeShortcutsClose(object sender, EventArgs e)
        {
            if (NativeShortcuts.Visibility != Visibility.Visible || shortcutsClosing) return;
            var session = shortcutsSession;
            shortcutsClosing = true;
            await shortcutChanges.WaitAsync();
            var returnToPreferences = false;
            try
            {
                if (session != shortcutsSession) return;
                returnToPreferences = shortcutsFromPreferences && preferencesOpen && !preferencesClosing;
                if (!returnToPreferences)
                {
                    NativeShortcuts.Visibility = Visibility.Collapsed;
                    EditorWorkspace.Visibility = Visibility.Visible;
                    if (!ShouldAvoidAutoSip) EditorWebView.Focus(FocusState.Programmatic);
                }

                await InvokeEditorShellAsync("closeShortcuts", !returnToPreferences && !ShouldAvoidAutoSip ? "true" : "false");
                if (!returnToPreferences && ShouldAvoidAutoSip && session == shortcutsSession)
                {
                    var model = await InvokeEditorShellAsync("getShellState");
                    if (session != shortcutsSession) return;
                    ApplyNativeShellState(JsonObject.Parse(model));
                    Button helpButton;
                    if (CompactMenuButton.Visibility == Visibility.Visible) CompactMenuButton.Focus(FocusState.Programmatic);
                    else if (nativeMenuButtons.TryGetValue("help", out helpButton)) helpButton.Focus(FocusState.Programmatic);
                }
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Close native shortcuts: " + ex.Message); }
            finally
            {
                shortcutChanges.Release();
                if (session == shortcutsSession)
                {
                    ResetNativeShortcuts();
                    if (returnToPreferences && preferencesOpen && !preferencesClosing)
                    {
                        NativePreferences.Visibility = Visibility.Visible;
                        NativePreferences.FocusLastControl();
                    }
                }
            }
        }

        private string nativeOutlineDescription;

        private void UpdateNativeOutlineSidebar(JsonObject model, JsonObject palette, bool dark, bool enabled)
        {
            var visible = GetBoolean(model, "visible");
            NativeOutlineSidebar.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
            nativeOutlineNarrow = GetBoolean(model, "narrow");
            NavigationSplitView.DisplayMode = nativeOutlineNarrow
                ? SplitViewDisplayMode.CompactOverlay : SplitViewDisplayMode.CompactInline;
            NavigationSplitView.OpenPaneLength = Math.Max(48, Math.Min(288, ActualWidth - 48));
            NavigationSplitView.IsPaneOpen = visible;
            // Keep the action column vertical and the footer pinned even in short windows.
            NavigationBody.MinHeight = visible ? 320 : 0;
            foreach (var action in navigationButtons)
            {
                var label = ((Grid)action.Value.Content).Children[1];
                label.Visibility = visible && action.Key != "panel:outline" ? Visibility.Visible : Visibility.Collapsed;
            }
            if (!visible)
            {
                NativeOutlineScrim.Visibility = Visibility.Collapsed;
                lastOutlineModel = null;
                lastOutlineTab = null;
                lastOutlineActiveLine = null;
                if (!string.IsNullOrEmpty(NativeOutlineFilter.Text))
                {
                    syncingOutlineFilter = true;
                    try { NativeOutlineFilter.Text = string.Empty; }
                    finally { syncingOutlineFilter = false; }
                }
                return;
            }
            NativeOutlineScrim.Visibility = enabled ? Visibility.Collapsed : Visibility.Visible;
            NativeOutlineRows.IsEnabled = enabled;
            NativeOutlineTab.IsEnabled = enabled;
            NativeBlocksTab.IsEnabled = enabled;
            NativeOutlineFilter.IsEnabled = enabled;
            NativeOutlineClose.Visibility = nativeOutlineNarrow ? Visibility.Visible : Visibility.Collapsed;
            var closeLabel = GetString(model, "closeLabel");
            outlineCloseLabel = closeLabel;
            outlineJumpLabel = GetString(model, "jumpLabel");
            outlineCopyLabel = GetString(model, "copyLabel");
            if (closeLabel.Length > 0)
            {
                AutomationProperties.SetName(NativeOutlineClose, closeLabel);
                ToolTipService.SetToolTip(NativeOutlineClose, closeLabel);
            }
            NativeOutlineSidebar.RequestedTheme = dark ? ElementTheme.Dark : ElementTheme.Light;

            var highContrast = new AccessibilitySettings().HighContrast;
            var bg = ParseColor(GetString(palette, "panelAlt"), dark ? ColorFromRgb(0x2e, 0x33, 0x38) : ColorFromRgb(0xfa, 0xfa, 0xfa));
            var surface = ParseColor(GetString(palette, "panel"), dark ? ColorFromRgb(0x36, 0x3b, 0x40) : Colors.White);
            var border = ParseColor(GetString(palette, "line"), dark ? ColorFromRgb(0x4a, 0x50, 0x55) : ColorFromRgb(0xe5, 0xe5, 0xe5));
            var soft = ParseColor(GetString(palette, "lineSoft"), border);
            var inkColor = ParseColor(GetString(palette, "ink"), dark ? Colors.White : Colors.Black);
            var mutedColor = ParseColor(GetString(palette, "muted"), inkColor);
            var accentColor = activeAccentColor;
            var highlightTextColor = activeAccentInkColor;
            if (highContrast)
            {
                var uiSettings = new UISettings();
                bg = surface = uiSettings.UIElementColor(UIElementType.Window);
                border = soft = inkColor = mutedColor = uiSettings.UIElementColor(UIElementType.WindowText);
                accentColor = uiSettings.UIElementColor(UIElementType.Highlight);
                highlightTextColor = uiSettings.UIElementColor(UIElementType.HighlightText);
            }
            var surfaceBrush = new SolidColorBrush(surface);
            var borderBrush = new SolidColorBrush(border);
            var softBrush = new SolidColorBrush(soft);
            var ink = new SolidColorBrush(inkColor);
            var muted = new SolidColorBrush(mutedColor);
            var h1Accent = new SolidColorBrush(accentColor);
            var activeTextBrush = new SolidColorBrush(highlightTextColor);
            var activeRowTint = new SolidColorBrush(highContrast
                ? accentColor
                : Color.FromArgb(dark ? (byte)0x28 : (byte)0x18, accentColor.R, accentColor.G, accentColor.B));
            var transparentBrush = new SolidColorBrush(Colors.Transparent);

            NativeOutlineSidebar.Background = new SolidColorBrush(bg);
            NativeOutlineSidebar.BorderBrush = borderBrush;
            NativeOutlineHeaderBorder.BorderBrush = borderBrush;
            NativeOutlineFilterBorder.BorderBrush = borderBrush;
            NativeOutlineEmptyIcon.Foreground = muted;
            NativeOutlineEmpty.Foreground = muted;
            NativeOutlineClose.Foreground = ink;
            if (highContrast) NativeOutlineFilter.ClearValue(Control.ForegroundProperty);
            else NativeOutlineFilter.Foreground = ink;

            var activeTab = GetString(model, "tab");
            if (lastOutlineTab != null && lastOutlineTab != activeTab && !string.IsNullOrEmpty(NativeOutlineFilter.Text))
            {
                syncingOutlineFilter = true;
                try { NativeOutlineFilter.Text = string.Empty; }
                finally { syncingOutlineFilter = false; }
            }
            lastOutlineTab = activeTab;
            lastOutlineModel = model;
            lastOutlinePalette = palette;
            lastOutlineDark = dark;

            var outlineActive = activeTab == "outline";
            NativeOutlineTab.Content = GetString(model, "outlineLabel");
            NativeBlocksTab.Content = GetString(model, "blocksLabel");
            NativeOutlineTab.IsChecked = outlineActive;
            NativeBlocksTab.IsChecked = !outlineActive;
            NativeOutlineTab.FontWeight = outlineActive ? FontWeights.SemiBold : FontWeights.Normal;
            NativeBlocksTab.FontWeight = !outlineActive ? FontWeights.SemiBold : FontWeights.Normal;
            NativeOutlineTab.Foreground = outlineActive ? ink : muted;
            NativeBlocksTab.Foreground = !outlineActive ? ink : muted;
            NativeOutlineFilter.PlaceholderText = GetString(model, "filterLabel");
            AutomationProperties.SetName(NativeOutlineFilter, NativeOutlineFilter.PlaceholderText);

            var filterQuery = NativeOutlineFilter.Text.Trim();
            var touch = UseTouchDensity;
            var description = model.Stringify() + "|" + filterQuery + "|" + dark + "|" + palette.Stringify() + "|" + highContrast + "|" + touch + "|" + activeAccentMode + "|" + accentColor.ToString();
            if (description == nativeOutlineDescription) return;
            nativeOutlineDescription = description;

            var items = model.GetNamedArray("items", new JsonArray());
            NativeOutlineFilterBorder.Visibility = items.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
            var activeLine = GetString(model, "activeLine");
            NativeOutlineRows.Items.Clear();
            var consolas = new FontFamily("Consolas");
            FrameworkElement activeRowElement = null;

            foreach (var value in items)
            {
                var item = value.GetObject();
                var labelText = GetString(item, "label");
                var detailText = GetString(item, "detail");
                var lineTag = GetString(item, "line");
                if (!string.IsNullOrEmpty(filterQuery) &&
                    labelText.IndexOf(filterQuery, StringComparison.OrdinalIgnoreCase) < 0 &&
                    detailText.IndexOf(filterQuery, StringComparison.OrdinalIgnoreCase) < 0)
                {
                    continue;
                }

                var isActive = !string.IsNullOrEmpty(activeLine) && lineTag == activeLine;
                var row = new Grid
                {
                    Tag = lineTag,
                    Background = isActive ? activeRowTint : transparentBrush
                };
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(3) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

                var indicatorBar = new Border
                {
                    Width = 3,
                    HorizontalAlignment = HorizontalAlignment.Left,
                    VerticalAlignment = VerticalAlignment.Stretch,
                    Background = isActive ? (highContrast ? activeTextBrush : h1Accent) : transparentBrush
                };
                row.Children.Add(indicatorBar);

                var rowContent = new Grid();
                if (outlineActive)
                {
                    var level = 1;
                    if (detailText.Length >= 2 && (detailText[0] == 'H' || detailText[0] == 'h'))
                    {
                        int parsed;
                        if (int.TryParse(detailText.Substring(1), out parsed) && parsed >= 1 && parsed <= 6) level = parsed;
                    }
                    var indentSteps = Math.Min(level - 1, 4);
                    var vPad = touch ? 10 : (level == 1 ? 6 : 5);
                    rowContent.Padding = new Thickness(9 + indentSteps * 10, vPad, 16, vPad);
                    rowContent.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(24) });
                    rowContent.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

                    var levelBlock = new TextBlock
                    {
                        Text = detailText,
                        FontFamily = consolas,
                        FontSize = touch ? 11 : 10.5,
                        Foreground = (isActive && highContrast) ? activeTextBrush : (isActive || level == 1 ? h1Accent : muted),
                        Opacity = isActive || level == 1 ? 0.95 : 0.72,
                        FontWeight = isActive || level == 1 ? FontWeights.SemiBold : FontWeights.Normal,
                        VerticalAlignment = VerticalAlignment.Center
                    };
                    var titleBlock = new TextBlock
                    {
                        Text = labelText,
                        FontSize = touch ? 13.5 : (level >= 3 ? 12 : 12.5),
                        FontWeight = (isActive || level == 1) ? FontWeights.SemiBold : FontWeights.Normal,
                        Foreground = (isActive && highContrast) ? activeTextBrush : ink,
                        TextTrimming = TextTrimming.CharacterEllipsis,
                        VerticalAlignment = VerticalAlignment.Center
                    };
                    rowContent.Children.Add(levelBlock);
                    Grid.SetColumn(titleBlock, 1);
                    rowContent.Children.Add(titleBlock);
                }
                else
                {
                    var vPad = touch ? 10 : 5;
                    rowContent.Padding = new Thickness(9, vPad, 16, vPad);
                    rowContent.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                    rowContent.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

                    var titleBlock = new TextBlock
                    {
                        Text = labelText,
                        FontSize = touch ? 13.5 : 12.5,
                        FontWeight = isActive ? FontWeights.SemiBold : FontWeights.Normal,
                        Foreground = (isActive && highContrast) ? activeTextBrush : ink,
                        TextTrimming = TextTrimming.CharacterEllipsis,
                        VerticalAlignment = VerticalAlignment.Center
                    };
                    var typeBadge = new Border
                    {
                        Background = surfaceBrush,
                        BorderBrush = isActive ? h1Accent : softBrush,
                        BorderThickness = new Thickness(1),
                        Padding = new Thickness(5, 1, 5, 1),
                        Margin = new Thickness(8, 0, 0, 0),
                        VerticalAlignment = VerticalAlignment.Center,
                        Child = new TextBlock
                        {
                            Text = detailText,
                            FontFamily = consolas,
                            FontSize = 10,
                            Foreground = isActive ? (highContrast ? ink : h1Accent) : muted
                        }
                    };
                    rowContent.Children.Add(titleBlock);
                    Grid.SetColumn(typeBadge, 1);
                    rowContent.Children.Add(typeBadge);
                }

                Grid.SetColumn(rowContent, 1);
                row.Children.Add(rowContent);

                AutomationProperties.SetName(row, string.IsNullOrEmpty(detailText) ? labelText : detailText + " " + labelText);
                ToolTipService.SetToolTip(row, labelText);
                row.RightTapped += (sender, args) =>
                {
                    args.Handled = true;
                    ShowOutlineRowContextMenu(row, args.GetPosition(row), lineTag, labelText);
                };
                NativeOutlineRows.Items.Add(row);
                if (isActive && activeRowElement == null) activeRowElement = row;
            }

            if (items.Count == 0)
            {
                NativeOutlineEmptyIcon.Glyph = outlineActive ? "\uE8FD" : "\uE8A5";
                NativeOutlineEmpty.Text = GetString(model, "empty");
                NativeOutlineEmptyState.Visibility = Visibility.Visible;
            }
            else if (NativeOutlineRows.Items.Count == 0)
            {
                NativeOutlineEmptyIcon.Glyph = "\uE721";
                NativeOutlineEmpty.Text = GetString(model, "filterEmpty");
                NativeOutlineEmptyState.Visibility = Visibility.Visible;
            }
            else
            {
                NativeOutlineEmptyState.Visibility = Visibility.Collapsed;
            }

            if (activeRowElement != null && activeLine != lastOutlineActiveLine)
            {
                NativeOutlineRows.ScrollIntoView(activeRowElement);
            }
            lastOutlineActiveLine = activeLine;
        }

        private void OnNativeOutlineFilterChanged(AutoSuggestBox sender, AutoSuggestBoxTextChangedEventArgs args)
        {
            if (syncingOutlineFilter || lastOutlineModel == null || NativeOutlineSidebar.Visibility != Visibility.Visible) return;
            nativeOutlineDescription = null;
            UpdateNativeOutlineSidebar(lastOutlineModel, lastOutlinePalette, lastOutlineDark, NativeOutlineRows.IsEnabled);
        }

        private async void OnNativeOutlineTabClick(object sender, RoutedEventArgs e)
        {
            var tab = (ToggleButton)sender;
            tab.IsChecked = true;
            try { await InvokeEditorShellAsync("selectNativeOutlineTab", (string)tab.Tag); }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine(ex); }
        }

        private async Task NavigateOutlineLineAsync(string lineTag)
        {
            var restoreFocus = !ShouldAvoidAutoSip;
            if (restoreFocus) EditorWebView.Focus(FocusState.Programmatic);
            try
            {
                await InvokeEditorShellAsync("navigateNativeOutline", lineTag, restoreFocus ? "true" : "false");
                if (nativeOutlineNarrow) await InvokeEditorShellAsync("closeNativeOutline");
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine(ex); }
        }

        private async void OnNativeOutlineItemClick(object sender, ItemClickEventArgs e)
        {
            var row = e.ClickedItem as FrameworkElement;
            if (row == null) return;
            await NavigateOutlineLineAsync((string)row.Tag);
        }

        private void ShowOutlineRowContextMenu(FrameworkElement anchor, Windows.Foundation.Point pos, string lineTag, string labelText)
        {
            if (!nativeShellReady || !NativeOutlineRows.IsEnabled || activeNativeMenu != null) return;
            var flyout = CreateThemedSidebarFlyout();
            var touch = UseTouchDensity;
            var highContrast = new AccessibilitySettings().HighContrast;
            var ink = activeInkBrush.Color;
            var sepColor = activeLineSoftColor;

            if (!string.IsNullOrEmpty(lineTag) && !string.IsNullOrEmpty(outlineJumpLabel))
            {
                flyout.Items.Add(NativeMenuStyling.CreateContextItem(
                    outlineJumpLabel, "\uE75F", string.Empty, true, touch, true, ink, sepColor, highContrast,
                    async (s, args) => await NavigateOutlineLineAsync(lineTag)));
            }
            if (!string.IsNullOrEmpty(labelText) && !string.IsNullOrEmpty(outlineCopyLabel))
            {
                flyout.Items.Add(NativeMenuStyling.CreateContextItem(
                    outlineCopyLabel, "\uE8C8", string.Empty, true, touch, true, ink, sepColor, highContrast,
                    (s, args) => CopyTextToClipboard(labelText)));
            }
            AppendOutlineSidebarCommonItems(flyout, flyout.Items.Count > 0);
            if (flyout.Items.Count > 0) flyout.ShowAt(anchor, pos);
        }

        private void OnNativeOutlineSidebarRightTapped(object sender, RightTappedRoutedEventArgs e)
        {
            if (e.Handled || !nativeShellReady || !NativeOutlineRows.IsEnabled || activeNativeMenu != null) return;
            e.Handled = true;
            var flyout = CreateThemedSidebarFlyout();
            AppendOutlineSidebarCommonItems(flyout, false);
            if (flyout.Items.Count > 0) flyout.ShowAt(NativeOutlineSidebar, e.GetPosition(NativeOutlineSidebar));
        }

        private void AppendOutlineSidebarCommonItems(MenuFlyout flyout, bool prependSeparator)
        {
            var touch = UseTouchDensity;
            var highContrast = new AccessibilitySettings().HighContrast;
            var ink = activeInkBrush.Color;
            var sepColor = activeLineSoftColor;

            if (prependSeparator)
            {
                var sep = new MenuFlyoutSeparator();
                NativeMenuStyling.ApplyItemChrome(sep, string.Empty, string.Empty, touch, true, ink, sepColor, highContrast);
                flyout.Items.Add(sep);
            }
            foreach (var tab in new[] { NativeOutlineTab, NativeBlocksTab })
            {
                var tabText = tab.Content as string;
                var tabTag = tab.Tag as string;
                if (string.IsNullOrEmpty(tabText) || string.IsNullOrEmpty(tabTag)) continue;
                var toggle = new ToggleMenuFlyoutItem
                {
                    Text = tabText,
                    IsChecked = tab.IsChecked == true,
                    IsEnabled = tab.IsEnabled
                };
                toggle.Click += async (s, args) =>
                {
                    try { await InvokeEditorShellAsync("selectNativeOutlineTab", tabTag); }
                    catch (Exception ex) { System.Diagnostics.Debug.WriteLine(ex); }
                };
                NativeMenuStyling.ApplyItemChrome(toggle, string.Empty, string.Empty, touch, true, ink, sepColor, highContrast);
                flyout.Items.Add(toggle);
            }
            if (nativeOutlineNarrow && !string.IsNullOrEmpty(outlineCloseLabel))
            {
                var sepClose = new MenuFlyoutSeparator();
                NativeMenuStyling.ApplyItemChrome(sepClose, string.Empty, string.Empty, touch, true, ink, sepColor, highContrast);
                flyout.Items.Add(sepClose);
                flyout.Items.Add(NativeMenuStyling.CreateContextItem(
                    outlineCloseLabel, "\uE711", string.Empty, true, touch, true, ink, sepColor, highContrast,
                    async (s, args) =>
                    {
                        try { await InvokeEditorShellAsync("closeNativeOutline"); }
                        catch (Exception ex) { System.Diagnostics.Debug.WriteLine(ex); }
                    }));
            }
        }

        private MenuFlyout CreateThemedSidebarFlyout()
        {
            var flyout = new MenuFlyout
            {
                MenuFlyoutPresenterStyle = GetMenuFlyoutPresenterStyle(
                    activeDarkTheme ? ElementTheme.Dark : ElementTheme.Light,
                    activePanelColor,
                    activeLineColor,
                    new AccessibilitySettings().HighContrast)
            };
            TrackNativeFlyout(flyout);
            return flyout;
        }

        private async void OnNativeOutlineCloseClick(object sender, RoutedEventArgs e)
        {
            try { await InvokeEditorShellAsync("closeNativeOutline"); }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine(ex); }
        }

        private void OnNavigationViewportChanged(object sender, SizeChangedEventArgs args)
        {
            NavigationBody.Height = args.NewSize.Height;
        }

        private async void OnNavigationPaneClosed(SplitView sender, object args)
        {
            // Light dismiss is initiated by SplitView. Model-driven closes already hid the outline.
            if (!nativeShellReady || sender.IsPaneOpen || NativeOutlineSidebar.Visibility != Visibility.Visible) return;
            try { await InvokeEditorShellAsync("closeNativeOutline"); }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine(ex); }
        }

        private async void OnNativeOutlineKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Key != VirtualKey.Escape || !NativeOutlineRows.IsEnabled) return;
            e.Handled = true;
            if (!string.IsNullOrEmpty(NativeOutlineFilter.Text))
            {
                NativeOutlineFilter.Text = string.Empty;
                return;
            }
            try
            {
                await InvokeEditorShellAsync("closeNativeOutline");
                EditorWebView.Focus(FocusState.Programmatic);
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine(ex); }
        }

        private string inspectorReferencesDescription;
        private bool syncingInspectorDetail;

        private void UpdateNativeInspectorDetail(JsonObject model, JsonObject palette, bool dark, bool enabled)
        {
            var visible = GetBoolean(model, "visible");
            var opening = visible && NativeInspectorDetail.Visibility != Visibility.Visible;
            NativeInspectorDetail.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
            if (!visible)
            {
                inspectorDetailNarrow = false;
                StopEntranceMotion(NativeInspectorDetail);
                return;
            }

            var narrow = GetBoolean(model, "narrow");
            inspectorDetailNarrow = narrow;
            var alignment = narrow ? HorizontalAlignment.Stretch : HorizontalAlignment.Right;
            var width = narrow ? double.NaN : Math.Max(0, model.GetNamedNumber("width"));
            var margin = new Thickness(0, Math.Max(0, model.GetNamedNumber("top")), 0, 0);
            NativeInspectorDetail.HorizontalAlignment = alignment;
            NativeInspectorDetail.Width = width;
            NativeInspectorDetail.Margin = margin;
            NativeInspectorScrim.HorizontalAlignment = alignment;
            NativeInspectorScrim.Width = width;
            NativeInspectorScrim.Margin = margin;
            NativeInspectorScrim.Visibility = enabled ? Visibility.Collapsed : Visibility.Visible;
            NativeInspectorDetail.IsHitTestVisible = enabled;
            if (opening && narrow)
            {
                PlayEntranceMotion(NativeInspectorDetail, NativeInspectorDetailTransform, 24, 0);
            }
            else if (!narrow)
            {
                StopEntranceMotion(NativeInspectorDetail);
            }
            NativeInspectorDetail.RequestedTheme = dark ? ElementTheme.Dark : ElementTheme.Light;

            var highContrast = new AccessibilitySettings().HighContrast;
            var bg = ParseColor(GetString(palette, "panelAlt"), dark ? ColorFromRgb(0x2e, 0x33, 0x38) : ColorFromRgb(0xfa, 0xfa, 0xfa));
            var surface = ParseColor(GetString(palette, "panel"), dark ? ColorFromRgb(0x36, 0x3b, 0x40) : Colors.White);
            var border = ParseColor(GetString(palette, "line"), dark ? ColorFromRgb(0x4a, 0x50, 0x55) : ColorFromRgb(0xe5, 0xe5, 0xe5));
            var soft = ParseColor(GetString(palette, "lineSoft"), border);
            var inkColor = ParseColor(GetString(palette, "ink"), dark ? Colors.White : Colors.Black);
            var mutedColor = ParseColor(GetString(palette, "muted"), inkColor);
            if (highContrast)
            {
                var uiSettings = new UISettings();
                bg = surface = uiSettings.UIElementColor(UIElementType.Window);
                border = soft = inkColor = mutedColor = uiSettings.UIElementColor(UIElementType.WindowText);
            }
            var surfaceBrush = new SolidColorBrush(surface);
            var borderBrush = new SolidColorBrush(border);
            var softBrush = new SolidColorBrush(soft);
            var ink = new SolidColorBrush(inkColor);
            var muted = new SolidColorBrush(mutedColor);

            NativeInspectorDetail.Background = new SolidColorBrush(bg);
            NativeInspectorDetail.BorderBrush = borderBrush;
            InspectorDetailHeaderBorder.BorderBrush = borderBrush;
            InspectorReferencesSeparator.BorderBrush = softBrush;

            var recentLabel = GetString(model, "recent");
            inspectorJumpLabel = GetString(model, "jumpLabel");
            inspectorCopyLabel = GetString(model, "copyLabel");
            InspectorRecentText.Text = recentLabel;
            InspectorRecentText.Foreground = ink;
            InspectorRecentIcon.Foreground = muted;
            AutomationProperties.SetName(InspectorRecent, recentLabel);
            InspectorDetailClose.Visibility = narrow ? Visibility.Visible : Visibility.Collapsed;
            InspectorDetailClose.Foreground = ink;

            InspectorFind.Background = InspectorReplace.Background = surfaceBrush;
            InspectorFind.BorderBrush = InspectorReplace.BorderBrush = borderBrush;
            InspectorFind.Foreground = InspectorReplace.Foreground = ink;
            InspectorFindIcon.Foreground = InspectorReplaceIcon.Foreground = muted;
            InspectorFind.PlaceholderText = GetString(model, "search");
            InspectorReplace.PlaceholderText = GetString(model, "replace");
            AutomationProperties.SetName(InspectorFind, InspectorFind.PlaceholderText);
            AutomationProperties.SetName(InspectorReplace, InspectorReplace.PlaceholderText);

            var matchCaseLabel = GetString(model, "matchCase");
            var wholeWordLabel = GetString(model, "wholeWord");
            var regexLabel = GetString(model, "regex");
            AutomationProperties.SetName(InspectorMatchCase, matchCaseLabel);
            AutomationProperties.SetName(InspectorWholeWord, wholeWordLabel);
            AutomationProperties.SetName(InspectorRegex, regexLabel);
            ToolTipService.SetToolTip(InspectorMatchCase, matchCaseLabel);
            ToolTipService.SetToolTip(InspectorWholeWord, wholeWordLabel);
            ToolTipService.SetToolTip(InspectorRegex, regexLabel);
            foreach (var flagButton in new[] { InspectorMatchCase, InspectorWholeWord, InspectorRegex })
            {
                if (highContrast)
                {
                    flagButton.ClearValue(Control.BackgroundProperty);
                    flagButton.ClearValue(Control.BorderBrushProperty);
                    flagButton.ClearValue(Control.ForegroundProperty);
                }
                else
                {
                    flagButton.Background = surfaceBrush;
                    flagButton.BorderBrush = borderBrush;
                    flagButton.Foreground = ink;
                }
            }

            InspectorPrev.Background = InspectorNext.Background = InspectorReplaceOne.Background = InspectorReplaceAll.Background = surfaceBrush;
            InspectorPrev.BorderBrush = InspectorNext.BorderBrush = InspectorReplaceOne.BorderBrush = InspectorReplaceAll.BorderBrush = borderBrush;
            InspectorPrev.Foreground = InspectorNext.Foreground = InspectorReplaceOne.Foreground = InspectorReplaceAll.Foreground = ink;
            var prevLabel = GetString(model, "prev");
            var nextLabel = GetString(model, "next");
            InspectorPrevText.Text = prevLabel;
            InspectorNextText.Text = nextLabel;
            InspectorPrevIcon.Foreground = InspectorNextIcon.Foreground = muted;
            AutomationProperties.SetName(InspectorPrev, prevLabel);
            AutomationProperties.SetName(InspectorNext, nextLabel);
            InspectorReplaceOne.Content = GetString(model, "replaceOne");
            InspectorReplaceAll.Content = GetString(model, "replaceAll");

            var readOnly = GetBoolean(model, "readOnly");
            InspectorReplace.IsEnabled = enabled && !readOnly;
            InspectorReplaceOne.IsEnabled = enabled && !readOnly;
            InspectorReplaceAll.IsEnabled = enabled && !readOnly;

            var statusText = GetString(model, "status");
            var hasStatus = !string.IsNullOrWhiteSpace(statusText);
            InspectorMatchStatus.Text = statusText;
            InspectorMatchBadge.Visibility = hasStatus ? Visibility.Visible : Visibility.Collapsed;
            if (hasStatus)
            {
                var matchCount = (int)model.GetNamedNumber("matchCount", 0);
                var hasError = GetBoolean(model, "hasError");
                var hasQuery = !string.IsNullOrEmpty(GetString(model, "query"));
                var warn = (hasQuery && matchCount == 0) || hasError;
                if (warn && !highContrast)
                {
                    InspectorMatchBadge.Background = new SolidColorBrush(dark ? ColorFromRgb(0x3e, 0x26, 0x26) : ColorFromRgb(0xfe, 0xf2, 0xf2));
                    InspectorMatchBadge.BorderBrush = new SolidColorBrush(dark ? ColorFromRgb(0x8c, 0x42, 0x3e) : ColorFromRgb(0xf5, 0xc2, 0xc0));
                    InspectorMatchStatus.Foreground = new SolidColorBrush(dark ? ColorFromRgb(0xf5, 0xa3, 0x9b) : ColorFromRgb(0xb4, 0x23, 0x18));
                }
                else
                {
                    InspectorMatchBadge.Background = surfaceBrush;
                    InspectorMatchBadge.BorderBrush = borderBrush;
                    InspectorMatchStatus.Foreground = ink;
                }
            }

            InspectorReferencesLabel.Text = GetString(model, "references");
            InspectorReferencesLabel.Foreground = muted;
            InspectorReferencesEmpty.Text = GetString(model, "referencesEmpty");
            InspectorReferencesEmpty.Foreground = muted;

            if (opening)
            {
                syncingInspectorDetail = true;
                try
                {
                    InspectorFind.Text = GetString(model, "query");
                    InspectorReplace.Text = GetString(model, "replacement");
                    var options = GetObject(model, "options");
                    InspectorMatchCase.IsChecked = GetBoolean(options, "caseSensitive");
                    InspectorWholeWord.IsChecked = GetBoolean(options, "wholeWord");
                    InspectorRegex.IsChecked = GetBoolean(options, "regex");
                }
                finally { syncingInspectorDetail = false; }
            }

            var rows = model.GetNamedArray("rows", new JsonArray());
            InspectorReferencesEmpty.Visibility = rows.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            var touch = UseTouchDensity;
            var description = rows.Stringify() + "|" + dark + "|" + palette.Stringify() + "|" + highContrast + "|" + touch;
            if (description == inspectorReferencesDescription) return;
            inspectorReferencesDescription = description;
            InspectorReferences.Children.Clear();
            var ghostStyle = (Style)Application.Current.Resources["TypelleGhostButtonStyle"];
            foreach (var row in rows)
            {
                var entry = row.GetObject();
                var line = GetString(entry, "line");
                var label = GetString(entry, "label");
                var contentGrid = new Grid();
                contentGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                contentGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                contentGrid.Children.Add(new FontIcon
                {
                    Glyph = "\uE71B",
                    FontSize = touch ? 13 : 12,
                    Foreground = muted,
                    Margin = new Thickness(0, 2, 8, 0),
                    VerticalAlignment = VerticalAlignment.Top
                });
                var labelText = new TextBlock
                {
                    Text = label,
                    FontSize = touch ? 13.5 : 12.5,
                    Foreground = ink,
                    TextWrapping = TextWrapping.Wrap,
                    MaxLines = 2,
                    TextTrimming = TextTrimming.CharacterEllipsis
                };
                Grid.SetColumn(labelText, 1);
                contentGrid.Children.Add(labelText);

                var link = new Button
                {
                    Style = ghostStyle,
                    Content = contentGrid,
                    Padding = touch ? new Thickness(8, 9, 8, 9) : new Thickness(6, 5, 6, 5),
                    Margin = new Thickness(0, 0, 0, touch ? 2 : 1),
                    HorizontalAlignment = HorizontalAlignment.Stretch,
                    HorizontalContentAlignment = HorizontalAlignment.Stretch,
                    IsEnabled = line.Length != 0
                };
                AutomationProperties.SetName(link, label);
                ToolTipService.SetToolTip(link, label);
                link.Click += async (sender, args) => await JumpToInspectorReferenceAsync(line);
                link.RightTapped += (sender, args) =>
                {
                    args.Handled = true;
                    ShowInspectorRefContextMenu(link, args.GetPosition(link), line, label);
                };
                InspectorReferences.Children.Add(link);
            }
        }

        private async Task JumpToInspectorReferenceAsync(string line)
        {
            if (!ShouldAvoidAutoSip) EditorWebView.Focus(FocusState.Programmatic);
            await RunInspectorDetailAsync("reference", line);
            if (inspectorDetailNarrow) await RunInspectorDetailAsync("close");
        }

        private void ShowInspectorRefContextMenu(FrameworkElement anchor, Windows.Foundation.Point pos, string line, string label)
        {
            if (!nativeShellReady || !NativeInspectorDetail.IsHitTestVisible || activeNativeMenu != null) return;
            var flyout = CreateThemedSidebarFlyout();
            var touch = UseTouchDensity;
            var highContrast = new AccessibilitySettings().HighContrast;
            var ink = activeInkBrush.Color;
            var sepColor = activeLineSoftColor;

            if (!string.IsNullOrEmpty(inspectorJumpLabel))
            {
                flyout.Items.Add(NativeMenuStyling.CreateContextItem(
                    inspectorJumpLabel, "\uE75F", string.Empty, line.Length != 0, touch, true, ink, sepColor, highContrast,
                    async (s, args) => await JumpToInspectorReferenceAsync(line)));
            }
            if (!string.IsNullOrEmpty(inspectorCopyLabel) && !string.IsNullOrEmpty(label))
            {
                flyout.Items.Add(NativeMenuStyling.CreateContextItem(
                    inspectorCopyLabel, "\uE8C8", string.Empty, true, touch, true, ink, sepColor, highContrast,
                    (s, args) => CopyTextToClipboard(label)));
            }
            if (flyout.Items.Count > 0) flyout.ShowAt(anchor, pos);
        }

        private async Task RunInspectorDetailAsync(string action, string line = "")
        {
            if (!nativeShellReady || NativeInspectorDetail.Visibility != Visibility.Visible || !NativeInspectorDetail.IsHitTestVisible) return;
            var flags = (InspectorMatchCase.IsChecked == true ? "1" : "0") +
                (InspectorWholeWord.IsChecked == true ? "1" : "0") + (InspectorRegex.IsChecked == true ? "1" : "0");
            try
            {
                await InvokeEditorShellAsync("executeNativeInspectorDetail", action,
                    InspectorFind.Text, InspectorReplace.Text, flags, line);
                if (action == "recent") await FocusNativeInspectorSummaryAsync();
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine(ex); }
        }

        private async void OnInspectorDetailClick(object sender, RoutedEventArgs e)
        {
            await RunInspectorDetailAsync((string)((FrameworkElement)sender).Tag);
        }

        private async void OnInspectorDetailTextChanged(object sender, TextChangedEventArgs e)
        {
            if (!syncingInspectorDetail) await RunInspectorDetailAsync("change");
        }

        private async void OnNativeInspectorDetailKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Key == VirtualKey.Escape)
            {
                e.Handled = true;
                await RunInspectorDetailAsync("close");
            }
            else if (e.Key == VirtualKey.Enter && (InspectorFind.FocusState != FocusState.Unfocused ||
                InspectorReplace.FocusState != FocusState.Unfocused))
            {
                e.Handled = true;
                var window = Window.Current.CoreWindow;
                bool shift = (window.GetKeyState(VirtualKey.Shift) & CoreVirtualKeyStates.Down) != 0;
                bool control = (window.GetKeyState(VirtualKey.Control) & CoreVirtualKeyStates.Down) != 0;
                await RunInspectorDetailAsync(InspectorFind.FocusState != FocusState.Unfocused ?
                    (shift ? "prev" : "next") : (control ? "replaceAll" : "replaceOne"));
            }
        }

        private void UpdateNativeInspectorSummary(JsonObject model, bool enabled)
        {
            var visible = model.GetNamedNumber("version", 0) == 1;
            var wasVisible = NativeInspectorSummary.Visibility == Visibility.Visible;
            NativeInspectorSummary.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
            if (!visible)
            {
                NativeInspectorScrim.Visibility = Visibility.Collapsed;
                StopEntranceMotion(NativeInspectorSummary);
                return;
            }

            NativeInspectorScrim.Visibility = enabled ? Visibility.Collapsed : Visibility.Visible;
            NativeInspectorSummary.IsEnabled = enabled;
            var description = model.Stringify();
            var narrow = GetBoolean(model, "narrow");
            if (narrow && !wasVisible)
            {
                PlayEntranceMotion(NativeInspectorSummary, NativeInspectorSummaryTransform, 24, 0);
            }
            else if (!narrow)
            {
                StopEntranceMotion(NativeInspectorSummary);
            }
            if (description == inspectorSummaryModel) return;

            inspectorSummaryNarrow = narrow;
            var alignment = inspectorSummaryNarrow ? HorizontalAlignment.Stretch : HorizontalAlignment.Right;
            var width = inspectorSummaryNarrow ? double.NaN : Math.Max(0, model.GetNamedNumber("width"));
            var margin = new Thickness(0, Math.Max(0, model.GetNamedNumber("top")), 0, 0);
            NativeInspectorSummary.HorizontalAlignment = alignment;
            NativeInspectorSummary.Width = width;
            NativeInspectorSummary.Margin = margin;
            NativeInspectorScrim.HorizontalAlignment = alignment;
            NativeInspectorScrim.Width = width;
            NativeInspectorScrim.Margin = margin;
            NativeInspectorSummary.ApplyModel(model);
            inspectorSummaryModel = description;
        }

        private async Task FocusNativeInspectorSummaryAsync()
        {
            if (!nativeShellReady) return;
            ApplyNativeShellState(JsonObject.Parse(await InvokeEditorShellAsync("getShellState")));
            if (NativeInspectorSummary.Visibility == Visibility.Visible && NativeInspectorSummary.IsEnabled)
                NativeInspectorSummary.FocusRecent();
        }

        private async void OnNativeInspectorSummaryAction(object sender, InspectorSummaryActionEventArgs e)
        {
            if (!nativeShellReady || NativeInspectorSummary.Visibility != Visibility.Visible || !NativeInspectorSummary.IsEnabled) return;
            try
            {
                if (e.Id == "search" || (e.Id == "references" && !ShouldAvoidAutoSip))
                    EditorWebView.Focus(FocusState.Programmatic);
                await InvokeEditorShellAsync("executeInspectorSummaryAction", e.Id, e.Value);
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Native inspector summary: " + ex.Message); }
        }

        private bool ShowNativeProductInfo(JsonObject model)
        {
            if (!nativeShellReady || preferencesOpen || shortcutsClosing || NativeShortcuts.Visibility == Visibility.Visible ||
                productInfoSession.Length != 0 || model.GetNamedNumber("version", 0) != 1) return false;

            var session = GetString(model, "session");
            var page = GetString(model, "page");
            if (session.Length == 0 || (page != "about" && page != "licenses" && page != "guide")) return false;

            NativeProductInfo.Open(model);
            if (activeNativeMenu != null) activeNativeMenu.Hide();
            NativeInlineToolbar.Visibility = Visibility.Collapsed;
            productInfoGeneration++;
            productInfoSession = session;
            NativeProductInfo.Visibility = Visibility.Visible;
            EditorWorkspace.Visibility = Visibility.Collapsed;
            NativeProductInfo.FocusInitialControl();
            return true;
        }

        private void UpdateNativeProductInfo(JsonObject payload)
        {
            if (productInfoSession.Length == 0 || productInfoClosing || GetString(payload, "session") != productInfoSession) return;

            var model = GetObject(payload, "model");
            if (GetString(model, "session") == productInfoSession && model.GetNamedNumber("version", 0) == 1)
                NativeProductInfo.ApplyModel(model);
            if (payload.ContainsKey("status")) NativeProductInfo.UpdateStatus(GetString(payload, "status"));
        }

        private void ResetNativeProductInfo()
        {
            productInfoGeneration++;
            productInfoSession = string.Empty;
            productInfoClosing = false;
            NativeProductInfo.Visibility = Visibility.Collapsed;
        }

        private async void OnNativeProductInfoAction(object sender, ProductInfoActionEventArgs e)
        {
            if (productInfoSession.Length == 0 || productInfoClosing) return;
            try { await InvokeEditorShellAsync("invokeProductInfoAction", e.Id, e.Value); }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Native product info action: " + ex.Message); }
        }

        private async void OnNativeProductInfoClose(object sender, EventArgs e)
        {
            if (productInfoSession.Length == 0 || productInfoClosing) return;
            var generation = productInfoGeneration;
            productInfoClosing = true;
            NativeProductInfo.Visibility = Visibility.Collapsed;
            EditorWorkspace.Visibility = Visibility.Visible;
            if (!ShouldAvoidAutoSip) EditorWebView.Focus(FocusState.Programmatic);

            try
            {
                await InvokeEditorShellAsync("closeProductInfo", ShouldAvoidAutoSip ? "false" : "true");
                if (ShouldAvoidAutoSip && generation == productInfoGeneration)
                {
                    var model = await InvokeEditorShellAsync("getShellState");
                    if (generation != productInfoGeneration) return;
                    ApplyNativeShellState(JsonObject.Parse(model));
                    Button helpButton;
                    if (CompactMenuButton.Visibility == Visibility.Visible) CompactMenuButton.Focus(FocusState.Programmatic);
                    else if (nativeMenuButtons.TryGetValue("help", out helpButton)) helpButton.Focus(FocusState.Programmatic);
                }
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Close native product info: " + ex.Message); }
            finally
            {
                if (generation == productInfoGeneration) ResetNativeProductInfo();
            }
        }

        private Style GetMenuFlyoutPresenterStyle(ElementTheme theme, Color panelColor, Color borderColor, bool highContrast)
        {
            var key = theme + "|" + panelColor + "|" + borderColor + "|" + highContrast;
            if (cachedMenuFlyoutPresenterStyle != null && lastMenuFlyoutKey == key)
            {
                return cachedMenuFlyoutPresenterStyle;
            }
            var style = NativeMenuStyling.BuildPresenterStyle(theme, panelColor, borderColor, highContrast);
            cachedMenuFlyoutPresenterStyle = style;
            lastMenuFlyoutKey = key;
            return style;
        }

        private void ApplyNativeShellState(JsonObject model)
        {
            if (model.GetNamedNumber("version", 0) != 1) throw new InvalidOperationException("Unsupported native shell contract.");
            var groups = model.GetNamedArray("menus");
            var actions = model.GetNamedArray("actions");
            nativeShellShortcuts = model.GetNamedArray("shortcuts", new JsonArray());
            webModalBackTarget = GetString(model, "webModalBackTarget");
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
                TrackNativeFlyout(compactMenu, CompactMenuButton);
                foreach (var value in groups)
                {
                    var group = value.GetObject();
                    var id = GetString(group, "id");
                    var button = new Button {
                        Tag = id,
                        Style = (Style)Application.Current.Resources["TypelleGhostButtonStyle"],
                        BorderThickness = new Thickness(0, 0, 0, 2),
                        BorderBrush = new SolidColorBrush(Colors.Transparent),
                        Padding = new Thickness(9, 4, 9, 2),
                        FontSize = 12.5
                    };
                    AutomationProperties.SetAutomationId(button, "NativeMenu-" + id);
                    button.Click += OnNativeMenuClick;
                    button.KeyDown += OnNativeMenuKeyDown;
                    NativeMenus.Children.Add(button);
                    nativeMenuButtons.Add(id, button);
                    var flyout = new MenuFlyout();
                    TrackNativeFlyout(flyout, button);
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
                    var isToggle = item.ContainsKey("checked") && id != "command:toggleTheme";
                    ButtonBase button = isToggle ? (ButtonBase)new ToggleButton() : new Button();
                    button.Tag = id;
                    button.Style = (Style)Application.Current.Resources[isToggle ? "TypelleGhostToggleButtonStyle" : "TypelleGhostButtonStyle"];
                    button.Padding = new Thickness(7, 4, 7, 4);
                    button.Margin = new Thickness(2, 0, 0, 0);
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
            if ((!nativeTitleDirty || NativeDocumentTitle.FocusState == FocusState.Unfocused) && NativeDocumentTitle.Text != nativeDocumentTitle)
            {
                nativeTitleSyncing = true;
                try { NativeDocumentTitle.Text = nativeDocumentTitle; }
                finally { nativeTitleSyncing = false; }
                nativeTitleDirty = false;
            }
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
                    var itemId = GetString(item, "id");
                    var itemLabel = GetString(item, "label");
                    var itemShortcut = GetString(item, "shortcut");
                    nativeMenuItemIcons[itemId] = GetString(item, "icon");
                    nativeMenuItemShortcuts[itemId] = itemShortcut;
                    foreach (var control in nativeMenuItems[itemId])
                    {
                        control.Text = itemLabel;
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
            UpdateNativeStatusBar(GetObject(model, "status"));
            ApplyNativePalette(dark, GetObject(model, "palette"));
            UpdateNativeInspectorSummary(GetObject(model, "inspectorSummary"), enabled);
            UpdateNativeOutlineSidebar(GetObject(model, "outlineSidebar"), GetObject(model, "palette"), dark, enabled);
            UpdateNativeInspectorDetail(GetObject(model, "inspectorDetail"), GetObject(model, "palette"), dark, enabled);
            var highContrast = new AccessibilitySettings().HighContrast;
            var presenterStyle = GetMenuFlyoutPresenterStyle(theme, activePanelColor, activeLineColor, highContrast);
            compactMenu.MenuFlyoutPresenterStyle = presenterStyle;
            foreach (var flyout in nativeMenuFlyouts.Values) flyout.MenuFlyoutPresenterStyle = presenterStyle;
            ApplyAdaptiveShellDensity();
            UpdateNativeShellLayout();
            UpdateNativeStatusBarLayout();
        }

        private void ApplyNativeMenuItemsChrome()
        {
            if (nativeMenuItems.Count == 0 && nativeCompactGroups.Count == 0) return;
            var touch = UseTouchDensity;
            var hideShortcut = touch && ActualWidth > 0 && ActualWidth <= 480;
            var highContrast = new AccessibilitySettings().HighContrast;
            var ink = activeInkBrush.Color;
            var sep = activeLineSoftColor;

            foreach (var pair in nativeMenuItems)
            {
                string glyph;
                if (!nativeMenuItemIcons.TryGetValue(pair.Key, out glyph)) glyph = string.Empty;
                string shortcut;
                if (!nativeMenuItemShortcuts.TryGetValue(pair.Key, out shortcut)) shortcut = string.Empty;
                foreach (var control in pair.Value)
                {
                    NativeMenuStyling.ApplyItemChrome(control, glyph, shortcut, touch, hideShortcut, ink, sep, highContrast);
                }
            }
            foreach (var groupItem in nativeCompactGroups.Values)
            {
                NativeMenuStyling.ApplyItemChrome(groupItem, string.Empty, string.Empty, touch, true, ink, sep, highContrast);
            }
            foreach (var separator in nativeMenuSeparators)
            {
                NativeMenuStyling.ApplyItemChrome(separator, string.Empty, string.Empty, touch, true, ink, sep, highContrast);
            }
        }

        private void UpdateNativeStatusBar(JsonObject status)
        {
            if (status == null || !status.ContainsKey("visible"))
            {
                statusBarModelVisible = false;
                NativeStatusBar.Visibility = Visibility.Collapsed;
                return;
            }
            statusBarModelVisible = GetBoolean(status, "visible");
            var showNavigation = GetBoolean(status, "navigationVisible");
            NavigationToggleSlot.Visibility = showNavigation ? Visibility.Visible : Visibility.Collapsed;
            NavigationPane.Visibility = showNavigation ? Visibility.Visible : Visibility.Collapsed;
            NavigationSplitView.CompactPaneLength = showNavigation ? 48 : 0;
            var statusActions = status.GetNamedArray("navigation", new JsonArray());
            var statusModes = status.GetNamedArray("modes", new JsonArray());
            if (navigationButtons.Count == 0 && statusActions.Count > 0)
            {
                foreach (var value in statusActions)
                {
                    var item = value.GetObject();
                    var id = GetString(item, "id");
                    var isToggle = item.ContainsKey("checked");
                    ButtonBase button = isToggle ? (ButtonBase)new ToggleButton() : new Button();
                    button.Tag = id;
                    button.Style = (Style)Application.Current.Resources[isToggle ? "TypelleGhostToggleButtonStyle" : "TypelleGhostButtonStyle"];
                    button.HorizontalAlignment = HorizontalAlignment.Stretch;
                    button.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                    button.Padding = new Thickness(0);
                    var row = new Grid();
                    row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(48) });
                    row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                    row.Children.Add(new FontIcon { Glyph = GetString(item, "icon"), FontSize = 16 });
                    var label = new TextBlock { FontSize = 14, VerticalAlignment = VerticalAlignment.Center,
                        Margin = new Thickness(0, 0, 12, 0), TextTrimming = TextTrimming.CharacterEllipsis };
                    Grid.SetColumn(label, 1);
                    row.Children.Add(label);
                    button.Content = row;
                    AutomationProperties.SetAutomationId(button, "NativeNavigation-" + id);
                    button.Click += OnNativeCommandClick;
                    if (id == "panel:outline")
                    {
                        label.Visibility = Visibility.Collapsed;
                        NavigationToggleSlot.Children.Add(button);
                    }
                    else
                    {
                        var stack = id == "command:settings" ? NavigationFooter : NavigationActions;
                        stack.Children.Add(button);
                    }
                    navigationButtons.Add(id, button);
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
                        Style = (Style)Application.Current.Resources["TypelleModeButtonStyle"],
                        Margin = modeIdx < statusModes.Count - 1 ? new Thickness(0, 0, 2, 0) : new Thickness(0)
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
                if (!navigationButtons.TryGetValue(id, out button)) continue;
                var row = (Grid)button.Content;
                ((TextBlock)row.Children[1]).Text = GetString(item, "label");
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
            if (!statusBarModelVisible)
            {
                NativeStatusBar.Visibility = Visibility.Collapsed;
                return;
            }
            var availableHeight = ActualHeight > 0 ? Math.Max(0, ActualHeight - (inputPaneVisible ? inputPaneHeight : 0)) : 600;
            if (inputPaneVisible && IsTouchInteraction && availableHeight < 240)
            {
                NativeStatusBar.Visibility = Visibility.Collapsed;
                return;
            }
            NativeStatusBar.Visibility = Visibility.Visible;

            var width = NativeStatusBar.ActualWidth > 0 ? NativeStatusBar.ActualWidth : ActualWidth;
            var phoneCompact = width > 0 && width <= 540;
            var mediumWrap = !phoneCompact && width > 0 && width <= 700;
            var narrow = width > 0 && width <= 820;

            NativeCharCount.Visibility = lastStatusShowWordCount && !narrow ? Visibility.Visible : Visibility.Collapsed;
            NativeReadTime.Visibility = lastStatusShowWordCount && !narrow ? Visibility.Visible : Visibility.Collapsed;

            if (phoneCompact)
            {
                NativeStatusBar.Padding = new Thickness(6, 0, 6, 0);
                NativeWordCount.Visibility = lastStatusShowWordCount && width >= 340 ? Visibility.Visible : Visibility.Collapsed;
                NativeWordCount.Margin = new Thickness(0, 0, 2, 0);
                NativeStatusSep1.Visibility = Visibility.Collapsed;
                NativeCursorButton.Visibility = Visibility.Collapsed;
                NativeStatusSep2.Visibility = Visibility.Collapsed;
                NativeSaveState.Visibility = Visibility.Collapsed;
                Grid.SetRow(NativeStatusDetails, 0);
                Grid.SetColumn(NativeStatusDetails, 1);
                Grid.SetColumnSpan(NativeStatusDetails, 1);
                NativeStatusDetails.HorizontalAlignment = HorizontalAlignment.Right;
                NativeStatusDetails.Margin = new Thickness(6, 0, 0, 0);
            }
            else
            {
                NativeStatusBar.Padding = new Thickness(8, 0, 10, 0);
                NativeWordCount.Visibility = lastStatusShowWordCount ? Visibility.Visible : Visibility.Collapsed;
                NativeWordCount.Margin = new Thickness(0, 0, 12, 0);
                NativeStatusSep1.Visibility = lastStatusShowWordCount ? Visibility.Visible : Visibility.Collapsed;
                NativeCursorButton.Visibility = Visibility.Visible;
                NativeStatusSep2.Visibility = Visibility.Visible;
                NativeSaveState.Visibility = Visibility.Visible;
                Grid.SetRow(NativeStatusDetails, mediumWrap ? 1 : 0);
                Grid.SetColumn(NativeStatusDetails, mediumWrap ? 0 : 1);
                Grid.SetColumnSpan(NativeStatusDetails, mediumWrap ? 2 : 1);
                NativeStatusDetails.HorizontalAlignment = mediumWrap ? HorizontalAlignment.Left : HorizontalAlignment.Right;
                NativeStatusDetails.Margin = mediumWrap ? new Thickness(0, 4, 0, 2) : new Thickness(12, 0, 0, 0);
            }

            foreach (var modeButton in nativeModeButtons.Values)
            {
                modeButton.MinWidth = phoneCompact ? 38 : 46;
                modeButton.Padding = phoneCompact ? new Thickness(7, 0, 7, 0) : new Thickness(10, 0, 10, 0);
            }
        }

        private static Color ChooseReadableInk(Color background)
        {
            var luminance = (0.299 * background.R + 0.587 * background.G + 0.114 * background.B) / 255.0;
            return luminance >= 0.58 ? ColorFromRgb(0x11, 0x11, 0x11) : ColorFromRgb(0xff, 0xff, 0xff);
        }

        private void ResolveEffectiveAccent(JsonObject palette, bool dark, bool highContrast, out Color accent, out Color accentInk)
        {
            if (highContrast)
            {
                var uiSettings = new UISettings();
                accent = uiSettings.UIElementColor(UIElementType.Highlight);
                accentInk = uiSettings.UIElementColor(UIElementType.HighlightText);
                return;
            }
            if (string.Equals(activeAccentMode, "system", StringComparison.Ordinal))
            {
                try
                {
                    var uiSettings = new UISettings();
                    accent = uiSettings.GetColorValue(UIColorType.Accent);
                    accentInk = ChooseReadableInk(accent);
                    return;
                }
                catch (Exception)
                {
                    // Fall back to Typelle theme accent when OS accent is unavailable.
                }
            }
            accent = ParseColor(GetString(palette, "accent"), dark ? ColorFromRgb(0x4e, 0x9a, 0xcf) : ColorFromRgb(0x41, 0x83, 0xc4));
            accentInk = ParseColor(GetString(palette, "accentInk"), dark ? ColorFromRgb(0x10, 0x23, 0x1f) : ColorFromRgb(0xff, 0xff, 0xff));
        }

        private static void UpdateAppBrush(string key, Color color)
        {
            object resource;
            if (Application.Current == null || !Application.Current.Resources.TryGetValue(key, out resource)) return;
            var brush = resource as SolidColorBrush;
            if (brush != null && brush.Color != color) brush.Color = color;
        }

        private static void SyncSharedThemeBrushes(
            Color panel,
            Color panelAlt,
            Color line,
            Color lineSoft,
            Color ink,
            Color muted,
            Color accent,
            Color accentInk)
        {
            UpdateAppBrush("TypelleSurfaceBrush", panel);
            UpdateAppBrush("TypelleSurfaceAltBrush", panelAlt);
            UpdateAppBrush("TypelleBorderBrush", line);
            UpdateAppBrush("TypelleBorderSoftBrush", lineSoft);
            UpdateAppBrush("TypelleInkBrush", ink);
            UpdateAppBrush("TypelleMutedBrush", muted);
            UpdateAppBrush("TypelleAccentBrush", accent);
            UpdateAppBrush("TypelleAccentInkBrush", accentInk);
        }

        private void ApplyNativePalette(bool dark, JsonObject palette)
        {
            palette = palette ?? new JsonObject();
            var accentModeValue = GetString(palette, "accentMode");
            if (!string.IsNullOrEmpty(accentModeValue))
            {
                activeAccentMode = string.Equals(accentModeValue, "system", StringComparison.OrdinalIgnoreCase) ? "system" : "typelle";
            }

            var panelColor = ParseColor(GetString(palette, "panel"), dark ? ColorFromRgb(0x36, 0x3b, 0x40) : ColorFromRgb(0xff, 0xff, 0xff));
            var panelAltColor = ParseColor(GetString(palette, "panelAlt"), dark ? ColorFromRgb(0x2e, 0x33, 0x38) : ColorFromRgb(0xfa, 0xfa, 0xfa));
            var inkColor = ParseColor(GetString(palette, "ink"), dark ? ColorFromRgb(0xc8, 0xcc, 0xd0) : ColorFromRgb(0x33, 0x33, 0x33));
            var mutedColor = ParseColor(GetString(palette, "muted"), dark ? ColorFromRgb(0x8d, 0x94, 0x9a) : ColorFromRgb(0x77, 0x77, 0x77));
            var lineColor = ParseColor(GetString(palette, "line"), dark ? ColorFromRgb(0x4a, 0x50, 0x55) : ColorFromRgb(0xe5, 0xe5, 0xe5));
            var lineSoftColor = ParseColor(GetString(palette, "lineSoft"), dark ? ColorFromRgb(0x43, 0x49, 0x4f) : ColorFromRgb(0xee, 0xee, 0xee));
            var goldColor = ParseColor(GetString(palette, "gold"), dark ? ColorFromRgb(0xc6, 0x90, 0x26) : ColorFromRgb(0xb0, 0x88, 0x00));

            var highContrast = new AccessibilitySettings().HighContrast;
            if (highContrast)
            {
                var uiSettings = new UISettings();
                panelColor = panelAltColor = uiSettings.UIElementColor(UIElementType.Window);
                inkColor = mutedColor = lineColor = lineSoftColor = goldColor = uiSettings.UIElementColor(UIElementType.WindowText);
            }

            Color effectiveAccent;
            Color effectiveAccentInk;
            ResolveEffectiveAccent(palette, dark, highContrast, out effectiveAccent, out effectiveAccentInk);

            lastThemeDark = dark;
            lastThemePalette = palette;
            activeDarkTheme = dark;
            activeAccentColor = effectiveAccent;
            activeAccentInkColor = effectiveAccentInk;
            activePanelColor = panelColor;
            activePanelAltColor = panelAltColor;
            activeLineColor = lineColor;
            activeLineSoftColor = lineSoftColor;

            SyncSharedThemeBrushes(panelColor, panelAltColor, lineColor, lineSoftColor, inkColor, mutedColor, effectiveAccent, effectiveAccentInk);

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
            NativeShell.Background = panelAltBrush;
            NativeShell.BorderBrush = lineBrush;
            NativeStatusBar.Background = panelAltBrush;
            NativeStatusBar.BorderBrush = lineBrush;
            NavigationSplitView.PaneBackground = panelAltBrush;
            NavigationPane.BorderBrush = lineBrush;
            NativeStatusSep1.Background = lineSoftBrush;
            NativeStatusSep2.Background = lineSoftBrush;
            NativeModeTrack.Background = panelBrush;
            NativeModeTrack.BorderBrush = lineBrush;
            NativeDirtyBadge.Foreground = goldBrush;
            NativeStatusDirtyMark.Foreground = goldBrush;
            NativeDocumentTitle.Foreground = inkBrush;
            CompactMenuButton.Foreground = inkBrush;

            foreach (var button in nativeMenuButtons.Values)
            {
                button.Foreground = inkBrush;
            }
            foreach (var button in nativeActionButtons.Values)
            {
                button.Foreground = inkBrush;
            }
            foreach (var button in navigationButtons.Values)
            {
                button.Foreground = inkBrush;
            }
            Brush activeModeBg = new SolidColorBrush(effectiveAccent);
            Brush activeModeFg = new SolidColorBrush(effectiveAccentInk);
            foreach (var button in nativeModeButtons.Values)
            {
                var isActive = button.FontWeight.Weight == FontWeights.SemiBold.Weight;
                button.Foreground = isActive ? activeModeFg : mutedBrush;
                button.Background = isActive ? activeModeBg : transparentBrush;
                button.BorderBrush = isActive ? activeModeBg : transparentBrush;
            }

            NativeWordCount.Foreground = mutedBrush;
            NativeCharCount.Foreground = mutedBrush;
            NativeReadTime.Foreground = mutedBrush;
            NativeCursorButton.Foreground = inkBrush;
            NativeSaveState.Foreground = mutedBrush;

            ApplyTitleBarPalette(dark, palette, effectiveAccent, effectiveAccentInk, highContrast);
            ApplyActiveMenuAnchorStyle();
            if (NativeInlineToolbar.Visibility == Visibility.Visible) ApplyNativeInlineToolbarPalette(dark);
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
                var accentModeValue = GetString(palette, "accentMode");
                if (!string.IsNullOrEmpty(accentModeValue))
                {
                    activeAccentMode = string.Equals(accentModeValue, "system", StringComparison.OrdinalIgnoreCase) ? "system" : "typelle";
                }

                var highContrast = new AccessibilitySettings().HighContrast;
                var panelColor = palette.Count > 0
                    ? ParseColor(GetString(palette, "panel"), activePanelColor)
                    : activePanelColor;
                var panelAltColor = palette.Count > 0
                    ? ParseColor(GetString(palette, "panelAlt"), activePanelAltColor)
                    : activePanelAltColor;
                var lineColor = palette.Count > 0
                    ? ParseColor(GetString(palette, "line"), activeLineColor)
                    : activeLineColor;
                var lineSoftColor = palette.Count > 0
                    ? ParseColor(GetString(palette, "lineSoft"), activeLineSoftColor)
                    : activeLineSoftColor;
                var inkColor = palette.Count > 0
                    ? ParseColor(GetString(palette, "ink"), activeInkBrush.Color)
                    : activeInkBrush.Color;
                var mutedColor = palette.Count > 0
                    ? ParseColor(GetString(palette, "muted"), activeMutedBrush.Color)
                    : activeMutedBrush.Color;

                if (highContrast)
                {
                    var uiSettings = new UISettings();
                    panelColor = panelAltColor = uiSettings.UIElementColor(UIElementType.Window);
                    lineColor = lineSoftColor = inkColor = mutedColor = uiSettings.UIElementColor(UIElementType.WindowText);
                }

                Color effectiveAccent;
                Color effectiveAccentInk;
                ResolveEffectiveAccent(palette, dark, highContrast, out effectiveAccent, out effectiveAccentInk);
                activeAccentColor = effectiveAccent;
                activeAccentInkColor = effectiveAccentInk;
                SyncSharedThemeBrushes(panelColor, panelAltColor, lineColor, lineSoftColor, inkColor, mutedColor, effectiveAccent, effectiveAccentInk);

                var panelBrush = new SolidColorBrush(panelColor);
                var panelAltBrush = new SolidColorBrush(panelAltColor);
                var borderBrush = new SolidColorBrush(lineColor);
                var softBorderBrush = new SolidColorBrush(lineSoftColor);
                var inkBrush = new SolidColorBrush(inkColor);

                var dialog = new ContentDialog
                {
                    Title = string.IsNullOrWhiteSpace(title) ? App.ProductName : title,
                    RequestedTheme = dark ? ElementTheme.Dark : ElementTheme.Light,
                    Style = Application.Current.Resources["TypelleContentDialogStyle"] as Style,
                    Background = panelBrush,
                    BorderBrush = borderBrush,
                    Foreground = inkBrush
                };
                if (!string.IsNullOrWhiteSpace(language)) dialog.Language = language;

                TextBox inputBox = null;
                if (isInput)
                {
                    inputBox = new TextBox
                    {
                        Style = (Style)Application.Current.Resources["TypelleTextBoxStyle"],
                        Text = inputValue,
                        Margin = new Thickness(0, 0, 0, 16)
                    };
                    if (!highContrast)
                    {
                        inputBox.Background = panelAltBrush;
                        inputBox.BorderBrush = borderBrush;
                        inputBox.Foreground = inkBrush;
                    }
                    if (!string.IsNullOrWhiteSpace(inputLabel))
                    {
                        AutomationProperties.SetName(inputBox, inputLabel);
                    }
                }

                var primaryIndex = -1;
                for (var i = 0; i < buttonEntries.Count; i += 1)
                {
                    if (GetBoolean(buttonEntries[i].GetObject(), "primary"))
                    {
                        primaryIndex = i;
                        break;
                    }
                }
                if (primaryIndex < 0 && buttonEntries.Count > 0) primaryIndex = 0;

                var chosenIndex = -1;
                var panel = new StackPanel();
                if (!string.IsNullOrEmpty(message))
                {
                    panel.Children.Add(new TextBlock
                    {
                        Text = message,
                        FontSize = 13.5,
                        LineHeight = 20,
                        Foreground = inkBrush,
                        TextWrapping = TextWrapping.WrapWholeWords,
                        Margin = new Thickness(0, 0, 0, inputBox != null ? 10 : 16)
                    });
                }
                if (inputBox != null)
                {
                    panel.Children.Add(inputBox);
                    inputBox.KeyDown += (sender, args) =>
                    {
                        if (args.Key != VirtualKey.Enter || primaryIndex < 0) return;
                        args.Handled = true;
                        chosenIndex = primaryIndex;
                        dialog.Hide();
                    };
                }

                if (buttonEntries.Count > 0)
                {
                    panel.Children.Add(new Border
                    {
                        Height = 1,
                        Background = softBorderBrush,
                        Margin = new Thickness(0, 2, 0, 14)
                    });

                    var buttonGrid = new Grid { HorizontalAlignment = HorizontalAlignment.Stretch };
                    var primaryStyle = Application.Current.Resources["TypellePrimaryButtonStyle"] as Style;
                    var secondaryStyle = Application.Current.Resources["TypelleSecondaryButtonStyle"] as Style;
                    var buttonHeight = UseTouchDensity ? 38 : 34;
                    Button firstButton = null;
                    Button primaryButton = null;

                    if (buttonEntries.Count == 1)
                    {
                        var entry = buttonEntries[0].GetObject();
                        var label = GetString(entry, "label");
                        var isPrimary = GetBoolean(entry, "primary");
                        var btn = new Button
                        {
                            Style = isPrimary ? primaryStyle : secondaryStyle,
                            Content = new TextBlock
                            {
                                Text = label,
                                TextAlignment = TextAlignment.Center,
                                TextWrapping = TextWrapping.Wrap
                            },
                            MinWidth = 112,
                            MinHeight = buttonHeight,
                            HorizontalAlignment = HorizontalAlignment.Right,
                            HorizontalContentAlignment = HorizontalAlignment.Center,
                            VerticalContentAlignment = VerticalAlignment.Center
                        };
                        if (!isPrimary && !highContrast)
                        {
                            btn.Background = panelAltBrush;
                            btn.BorderBrush = borderBrush;
                            btn.Foreground = inkBrush;
                        }
                        AutomationProperties.SetName(btn, label);
                        btn.Click += (sender, args) =>
                        {
                            chosenIndex = 0;
                            dialog.Hide();
                        };
                        buttonGrid.Children.Add(btn);
                        firstButton = btn;
                        if (isPrimary) primaryButton = btn;
                    }
                    else
                    {
                        for (var i = 0; i < buttonEntries.Count; i += 1)
                        {
                            buttonGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                            var entry = buttonEntries[i].GetObject();
                            var idx = i;
                            var label = GetString(entry, "label");
                            var isPrimary = GetBoolean(entry, "primary");
                            var btn = new Button
                            {
                                Style = isPrimary ? primaryStyle : secondaryStyle,
                                Content = new TextBlock
                                {
                                    Text = label,
                                    TextAlignment = TextAlignment.Center,
                                    TextWrapping = TextWrapping.Wrap
                                },
                                MinHeight = buttonHeight,
                                HorizontalAlignment = HorizontalAlignment.Stretch,
                                VerticalAlignment = VerticalAlignment.Stretch,
                                HorizontalContentAlignment = HorizontalAlignment.Stretch,
                                VerticalContentAlignment = VerticalAlignment.Center,
                                Margin = i < buttonEntries.Count - 1 ? new Thickness(0, 0, 8, 0) : new Thickness(0)
                            };
                            if (!isPrimary && !highContrast)
                            {
                                btn.Background = panelAltBrush;
                                btn.BorderBrush = borderBrush;
                                btn.Foreground = inkBrush;
                            }
                            AutomationProperties.SetName(btn, label);
                            btn.Click += (sender, args) =>
                            {
                                chosenIndex = idx;
                                dialog.Hide();
                            };
                            Grid.SetColumn(btn, i);
                            buttonGrid.Children.Add(btn);
                            if (i == 0) firstButton = btn;
                            if (isPrimary && primaryButton == null) primaryButton = btn;
                        }
                    }

                    panel.Children.Add(buttonGrid);
                    dialog.Opened += (sender, args) =>
                    {
                        if (inputBox != null)
                        {
                            inputBox.Focus(FocusState.Programmatic);
                            inputBox.SelectAll();
                        }
                        else if (primaryButton != null)
                        {
                            primaryButton.Focus(FocusState.Programmatic);
                        }
                        else if (firstButton != null)
                        {
                            firstButton.Focus(FocusState.Programmatic);
                        }
                    };
                }

                dialog.Content = panel;
                await dialog.ShowAsync();
                return new JsonObject
                {
                    ["canceled"] = JsonValue.CreateBooleanValue(chosenIndex < 0),
                    ["buttonIndex"] = JsonValue.CreateNumberValue(chosenIndex),
                    ["inputValue"] = JsonValue.CreateStringValue(inputBox != null ? inputBox.Text : string.Empty)
                };
            }
            finally
            {
                if (NativePreferences.Visibility == Visibility.Visible) NativePreferences.FocusLastControl();
                else if (NativeProductInfo.Visibility == Visibility.Visible) NativeProductInfo.FocusInitialControl();
                else if (inspectorSummaryNarrow && NativeInspectorSummary.Visibility == Visibility.Visible) NativeInspectorSummary.FocusRecent();
                else if (!ShouldAvoidAutoSip) EditorWebView.Focus(FocusState.Programmatic);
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
            var highContrast = new AccessibilitySettings().HighContrast;
            var touch = UseTouchDensity;
            var hideShortcut = touch && ActualWidth > 0 && ActualWidth <= 480;
            var inkColor = activeInkBrush.Color;
            var sepColor = activeLineSoftColor;
            flyout.MenuFlyoutPresenterStyle = GetMenuFlyoutPresenterStyle(
                dark ? ElementTheme.Dark : ElementTheme.Light,
                activePanelColor,
                activeLineColor,
                highContrast);
            var invoked = false;

            Func<JsonObject, MenuFlyoutItemBase> buildItem = null;
            buildItem = entry =>
            {
                if (GetBoolean(entry, "separator"))
                {
                    var sep = new MenuFlyoutSeparator();
                    NativeMenuStyling.ApplyItemChrome(sep, string.Empty, string.Empty, touch, true, inkColor, sepColor, highContrast);
                    return sep;
                }
                if (entry.ContainsKey("items"))
                {
                    var sub = new MenuFlyoutSubItem
                    {
                        Text = GetString(entry, "label"),
                        IsEnabled = GetBoolean(entry, "enabled")
                    };
                    NativeMenuStyling.ApplyItemChrome(sub, GetString(entry, "icon"), string.Empty, touch, true, inkColor, sepColor, highContrast);
                    foreach (var childValue in entry.GetNamedArray("items"))
                    {
                        sub.Items.Add(buildItem(childValue.GetObject()));
                    }
                    return sub;
                }
                var itemId = GetString(entry, "id");
                var itemLabel = GetString(entry, "label");
                var itemShortcut = GetString(entry, "shortcut");
                var control = new MenuFlyoutItem
                {
                    Text = itemLabel,
                    IsEnabled = GetBoolean(entry, "enabled")
                };
                NativeMenuStyling.ApplyItemChrome(control, GetString(entry, "icon"), itemShortcut, touch, hideShortcut, inkColor, sepColor, highContrast);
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
                        !openingNativeMenu && nativeDialogGate.CurrentCount > 0 && EditorWorkspace.Visibility == Visibility.Visible && !ShouldAvoidAutoSip)
                        EditorWebView.Focus(FocusState.Programmatic);
                }
                catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Close native context menu: " + ex.Message); }
            };

            nativeContextMenuId = contextId;
            if (activeNativeMenu != null) activeNativeMenu.Hide();
            NativeInlineToolbar.Visibility = Visibility.Collapsed;
            var vw = Math.Max(1.0, payload.GetNamedNumber("viewportWidth", EditorWebView.ActualWidth));
            var vh = Math.Max(1.0, payload.GetNamedNumber("viewportHeight", EditorWebView.ActualHeight));
            var vx = Math.Max(0.0, Math.Min(vw, payload.GetNamedNumber("x", 0)));
            var vy = Math.Max(0.0, Math.Min(vh, payload.GetNamedNumber("y", 0)));
            var hostW = Math.Max(16.0, EditorWebView.ActualWidth);
            var hostH = Math.Max(16.0, EditorWebView.ActualHeight);
            var px = Math.Max(4.0, Math.Min(hostW - 4.0, (vx / vw) * hostW));
            var py = Math.Max(4.0, Math.Min(hostH - 4.0, (vy / vh) * hostH));
            var workspacePoint = EditorWebView.TransformToVisual(EditorWorkspace).TransformPoint(new Windows.Foundation.Point(px, py));
            try
            {
                flyout.ShowAt(EditorWorkspace, workspacePoint);
            }
            catch (Exception ex)
            {
                System.Diagnostics.Debug.WriteLine("ShowAt(EditorWorkspace) failed: " + ex.Message);
                var windowPoint = EditorWebView.TransformToVisual(Window.Current.Content).TransformPoint(new Windows.Foundation.Point(px, py));
                flyout.ShowAt(null, windowPoint);
            }
            return new JsonObject { ["shown"] = JsonValue.CreateBooleanValue(true) };
        }

        private JsonObject UpdateNativeInlineToolbar(JsonObject payload)
        {
            if (!nativeShellReady || !GetBoolean(payload, "visible"))
            {
                NativeInlineToolbar.Visibility = Visibility.Collapsed;
                return new JsonObject { ["shown"] = JsonValue.CreateBooleanValue(false) };
            }

            var items = payload.GetNamedArray("items", new JsonArray());
            if (items.Count == 0)
            {
                NativeInlineToolbar.Visibility = Visibility.Collapsed;
                return new JsonObject { ["shown"] = JsonValue.CreateBooleanValue(false) };
            }

            var dark = GetBoolean(payload, "dark");
            var touch = UseTouchDensity;
            var btnWidth = touch ? 42.0 : 38.0;
            var btnHeight = touch ? 42.0 : 40.0;

            var rebuild = NativeInlineToolbarButtons.Children.Count != items.Count;
            if (!rebuild)
            {
                for (var i = 0; i < items.Count; i++)
                {
                    var expectedId = GetString(items[i].GetObject(), "id");
                    var existing = NativeInlineToolbarButtons.Children[i] as FrameworkElement;
                    if (existing == null || (existing.Tag as string) != expectedId)
                    {
                        rebuild = true;
                        break;
                    }
                }
            }

            if (rebuild)
            {
                NativeInlineToolbarButtons.Children.Clear();
                nativeInlineToolbarButtons.Clear();
                foreach (var value in items)
                {
                    var entry = value.GetObject();
                    var actionId = GetString(entry, "id");
                    var glyph = GetString(entry, "icon");
                    var button = new AppBarButton
                    {
                        Tag = actionId,
                        IsCompact = true,
                        AllowFocusOnInteraction = false,
                        Background = new SolidColorBrush(Colors.Transparent),
                        BorderThickness = new Thickness(0),
                        Padding = new Thickness(0),
                        Icon = new FontIcon
                        {
                            FontFamily = new FontFamily("Segoe MDL2 Assets"),
                            Glyph = string.IsNullOrEmpty(glyph) ? "\uE8DD" : glyph,
                            FontSize = 14
                        }
                    };
                    AutomationProperties.SetAutomationId(button, "NativeInline-" + actionId);
                    button.Click += OnNativeInlineToolbarButtonClick;
                    NativeInlineToolbarButtons.Children.Add(button);
                    nativeInlineToolbarButtons[actionId] = button;
                }
            }

            foreach (var value in items)
            {
                var entry = value.GetObject();
                var actionId = GetString(entry, "id");
                AppBarButton button;
                if (!nativeInlineToolbarButtons.TryGetValue(actionId, out button)) continue;
                button.Width = btnWidth;
                button.Height = btnHeight;
                var label = GetString(entry, "label");
                button.Label = label;
                AutomationProperties.SetName(button, label);
                ToolTipService.SetToolTip(button, NativeMenuText(entry));
                var glyph = GetString(entry, "icon");
                var fontIcon = button.Icon as FontIcon;
                if (fontIcon != null && !string.IsNullOrEmpty(glyph) && fontIcon.Glyph != glyph) fontIcon.Glyph = glyph;
            }

            ApplyNativeInlineToolbarPalette(dark);

            var vw = Math.Max(1.0, payload.GetNamedNumber("viewportWidth", EditorWebView.ActualWidth));
            var vh = Math.Max(1.0, payload.GetNamedNumber("viewportHeight", EditorWebView.ActualHeight));
            var hostW = Math.Max(16.0, EditorWebView.ActualWidth);
            var hostH = Math.Max(16.0, EditorWebView.ActualHeight);
            var selLeft = (payload.GetNamedNumber("left", 0) / vw) * hostW;
            var selTop = (payload.GetNamedNumber("top", 0) / vh) * hostH;
            var selRight = (payload.GetNamedNumber("right", selLeft) / vw) * hostW;
            var selBottom = (payload.GetNamedNumber("bottom", selTop) / vh) * hostH;
            var barWidth = items.Count * btnWidth + 6.0;
            var barHeight = btnHeight + 6.0;
            var rightInset = (NativeInspectorDetail.Visibility == Visibility.Visible && NativeInspectorScrim.Visibility != Visibility.Visible)
                ? NativeInspectorDetail.ActualWidth
                : ((NativeInspectorSummary.Visibility == Visibility.Visible && NativeInspectorScrim.Visibility != Visibility.Visible) ? NativeInspectorSummary.ActualWidth : 0.0);
            var minLeft = 8.0;
            var maxLeft = Math.Max(minLeft, hostW - rightInset - barWidth - 8.0);
            var barLeft = Math.Max(minLeft, Math.Min(maxLeft, (selLeft + selRight - barWidth) / 2.0));
            var barTop = selTop - barHeight - 8.0;
            if (barTop < 8.0) barTop = selBottom + 8.0;
            barTop = Math.Max(8.0, Math.Min(Math.Max(8.0, hostH - barHeight - 8.0), barTop));
            NativeInlineToolbar.Margin = new Thickness(barLeft, barTop, 0, 0);
            NativeInlineToolbar.Visibility = Visibility.Visible;
            return new JsonObject { ["shown"] = JsonValue.CreateBooleanValue(true) };
        }

        private void ApplyNativeInlineToolbarPalette(bool dark)
        {
            var highContrast = new AccessibilitySettings().HighContrast;
            Brush bg = new SolidColorBrush(activePanelColor);
            Brush border = new SolidColorBrush(activeLineColor);
            Brush fg = new SolidColorBrush(activeInkBrush.Color);
            if (highContrast)
            {
                var uiSettings = new UISettings();
                bg = new SolidColorBrush(uiSettings.UIElementColor(UIElementType.Window));
                border = fg = new SolidColorBrush(uiSettings.UIElementColor(UIElementType.WindowText));
            }
            NativeInlineToolbar.RequestedTheme = dark ? ElementTheme.Dark : ElementTheme.Light;
            NativeInlineToolbar.Background = bg;
            NativeInlineToolbar.BorderBrush = border;
            foreach (var button in nativeInlineToolbarButtons.Values)
            {
                if (highContrast) button.ClearValue(Control.ForegroundProperty);
                else button.Foreground = fg;
            }
        }

        private async void OnNativeInlineToolbarButtonClick(object sender, RoutedEventArgs e)
        {
            var button = sender as FrameworkElement;
            var action = button != null ? button.Tag as string : null;
            if (string.IsNullOrEmpty(action) || !nativeShellReady) return;
            NativeInlineToolbar.Visibility = Visibility.Collapsed;
            try
            {
                await CommitNativeTitleAsync();
                await InvokeEditorShellAsync("executeInlineToolbarAction", action);
                ApplyNativeShellState(JsonObject.Parse(await InvokeEditorShellAsync("getShellState")));
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Native inline toolbar: " + ex.Message); }
        }

        private void OnNativeStatusBarRightTapped(object sender, RightTappedRoutedEventArgs e)
        {
            if (e.Handled || !nativeShellReady || activeNativeMenu != null || NativeStatusBar.Visibility != Visibility.Visible) return;
            e.Handled = true;
            var flyout = CreateThemedSidebarFlyout();
            var touch = UseTouchDensity;
            var highContrast = new AccessibilitySettings().HighContrast;
            var ink = activeInkBrush.Color;
            var sepColor = activeLineSoftColor;

            foreach (var modeButton in nativeModeButtons.Values)
            {
                var cmdId = modeButton.Tag as string;
                var label = modeButton.Content as string;
                if (string.IsNullOrEmpty(cmdId) || string.IsNullOrEmpty(label)) continue;
                var toggle = new ToggleMenuFlyoutItem
                {
                    Text = label,
                    IsChecked = modeButton.FontWeight.Weight == FontWeights.SemiBold.Weight,
                    IsEnabled = modeButton.IsEnabled
                };
                toggle.Click += async (s, args) => await ExecuteNativeCommandAsync(cmdId, true);
                NativeMenuStyling.ApplyItemChrome(toggle, string.Empty, string.Empty, touch, true, ink, sepColor, highContrast);
                flyout.Items.Add(toggle);
            }
            if (flyout.Items.Count > 0 && navigationButtons.Count > 0)
            {
                var sep = new MenuFlyoutSeparator();
                NativeMenuStyling.ApplyItemChrome(sep, string.Empty, string.Empty, touch, true, ink, sepColor, highContrast);
                flyout.Items.Add(sep);
            }
            foreach (var statusButton in navigationButtons.Values)
            {
                var cmdId = statusButton.Tag as string;
                var label = AutomationProperties.GetName(statusButton);
                if (string.IsNullOrEmpty(cmdId) || string.IsNullOrEmpty(label)) continue;
                var glyph = ((FontIcon)((Grid)statusButton.Content).Children[0]).Glyph;
                var toggleBtn = statusButton as ToggleButton;
                if (toggleBtn != null)
                {
                    var item = new ToggleMenuFlyoutItem
                    {
                        Text = label,
                        IsChecked = toggleBtn.IsChecked == true,
                        IsEnabled = statusButton.IsEnabled
                    };
                    item.Click += async (s, args) => await ExecuteNativeCommandAsync(cmdId, true);
                    NativeMenuStyling.ApplyItemChrome(item, glyph, string.Empty, touch, true, ink, sepColor, highContrast);
                    flyout.Items.Add(item);
                }
                else
                {
                    flyout.Items.Add(NativeMenuStyling.CreateContextItem(
                        label, glyph, string.Empty, statusButton.IsEnabled, touch, true, ink, sepColor, highContrast,
                        async (s, args) => await ExecuteNativeCommandAsync(cmdId, true)));
                }
            }
            if (flyout.Items.Count > 0) flyout.ShowAt(NativeStatusBar, e.GetPosition(NativeStatusBar));
        }

        private async Task ExecuteNativeContextItemAsync(string contextId, string id)
        {
            if (!nativeShellReady || nativeContextMenuId != contextId) return;
            try
            {
                await CommitNativeTitleAsync();
                if (!nativeShellReady || nativeContextMenuId != contextId) return;
                if (!ShouldAvoidAutoSip) EditorWebView.Focus(FocusState.Programmatic);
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
            if (GetBoolean(item, "separator"))
            {
                var sep = new MenuFlyoutSeparator();
                nativeMenuSeparators.Add(sep);
                return sep;
            }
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

        private void TrackNativeFlyout(MenuFlyout flyout, Button anchorButton = null)
        {
            flyout.Opened += (sender, args) =>
            {
                activeNativeMenu = flyout;
                if (anchorButton != null) SetActiveMenuAnchor(anchorButton);
            };
            flyout.Closed += (sender, args) =>
            {
                if (activeNativeMenu == flyout)
                {
                    activeNativeMenu = null;
                    if (anchorButton != null && activeMenuAnchorButton == anchorButton) SetActiveMenuAnchor(null);
                }
            };
        }

        private void SetActiveMenuAnchor(Button button)
        {
            if (activeMenuAnchorButton != null && activeMenuAnchorButton != button)
            {
                RestoreMenuAnchorStyle(activeMenuAnchorButton);
            }
            activeMenuAnchorButton = button;
            ApplyActiveMenuAnchorStyle();
        }

        private void RestoreMenuAnchorStyle(Button button)
        {
            if (button == null) return;
            button.Background = new SolidColorBrush(Colors.Transparent);
            button.BorderBrush = new SolidColorBrush(Colors.Transparent);
            button.BorderThickness = new Thickness(0, 0, 0, 2);
            if (new AccessibilitySettings().HighContrast) button.ClearValue(Control.ForegroundProperty);
            else if (activeInkBrush != null) button.Foreground = activeInkBrush;
        }

        private void ApplyActiveMenuAnchorStyle()
        {
            if (activeMenuAnchorButton == null) return;
            var highContrast = new AccessibilitySettings().HighContrast;
            if (highContrast)
            {
                var uiSettings = new UISettings();
                var hi = new SolidColorBrush(uiSettings.UIElementColor(UIElementType.Highlight));
                var hiText = new SolidColorBrush(uiSettings.UIElementColor(UIElementType.HighlightText));
                activeMenuAnchorButton.Background = hi;
                activeMenuAnchorButton.BorderBrush = hiText;
                activeMenuAnchorButton.Foreground = hiText;
            }
            else
            {
                var inkColor = activeInkBrush != null ? activeInkBrush.Color : (activeDarkTheme ? Colors.White : Colors.Black);
                activeMenuAnchorButton.Background = new SolidColorBrush(Color.FromArgb(activeDarkTheme ? (byte)0x22 : (byte)0x12, inkColor.R, inkColor.G, inkColor.B));
                activeMenuAnchorButton.BorderBrush = new SolidColorBrush(activeAccentColor);
                if (activeInkBrush != null) activeMenuAnchorButton.Foreground = activeInkBrush;
            }
            activeMenuAnchorButton.BorderThickness = new Thickness(0, 0, 0, 2);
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
                // Mobile shell actions can run without opening the editor's input pane.
                var changesAppearance = id == "command:toggleTheme" || id == "command:toggleUiStyle" ||
                    id.StartsWith("theme:", StringComparison.Ordinal) || id.StartsWith("uiStyle:", StringComparison.Ordinal);
                var staysInShell = changesAppearance || id == "command:settings" || id == "command:recentFiles" ||
                    id == "command:about" || id == "command:licenses" || id == "command:userGuide" || id.StartsWith("panel:", StringComparison.Ordinal);
                var restoreEditorFocus = !ShouldAvoidAutoSip || !staysInShell;
                if (restoreEditorFocus) EditorWebView.Focus(FocusState.Programmatic);
                await InvokeEditorShellAsync("executeMenuItem", id, restoreEditorFocus ? "true" : "false");
                ApplyNativeShellState(JsonObject.Parse(await InvokeEditorShellAsync("getShellState")));
            }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Native command: " + ex.Message); }
        }

        private void OnNativeInspectorSummaryKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Key == VirtualKey.Escape && inspectorSummaryNarrow) return;
            OnNativeShellKeyDown(sender, e);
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
            var chord = GetShortcutChord(e.Key);
            if (chord == "F10")
            {
                e.Handled = true;
                var target = CompactMenuButton.Visibility == Visibility.Visible ? CompactMenuButton : nativeMenuButtons.Values.FirstOrDefault();
                if (target != null) target.Focus(FocusState.Keyboard);
                return;
            }
            if (chord.Length == 0) return;
            var match = nativeShellShortcuts.Select(value => value.GetObject()).FirstOrDefault(item =>
                GetBoolean(item, "enabled") && string.Equals(GetString(item, "shortcut"), chord, StringComparison.OrdinalIgnoreCase));
            if (match == null) return;
            // TextBox retains its own selection, clipboard and undo shortcuts.
            var window = CoreWindow.GetForCurrentThread();
            if (NativeDocumentTitle.FocusState != FocusState.Unfocused && IsKeyDown(window, VirtualKey.Control)
                && !IsKeyDown(window, VirtualKey.Menu) && !IsMetaKeyDown(window)
                && new[] { VirtualKey.A, VirtualKey.C, VirtualKey.X, VirtualKey.V, VirtualKey.Z, VirtualKey.Y }.Contains(e.Key)) return;
            e.Handled = true;
            await ExecuteNativeCommandAsync(GetString(match, "id"), true);
        }

        internal static string GetShortcutChord(VirtualKey key)
        {
            var code = (int)key;
            var keyName = (code >= 48 && code <= 57) || (code >= 65 && code <= 90) ? ((char)code).ToString()
                : code >= 112 && code <= 123 ? "F" + (code - 111)
                : key == VirtualKey.Space ? "Space"
                : code == 188 ? "," : code == 187 ? "=" : code == 189 ? "-" : code == 191 ? "/" : "";
            if (keyName.Length == 0) return string.Empty;
            var window = CoreWindow.GetForCurrentThread();
            return (IsKeyDown(window, VirtualKey.Control) ? "Ctrl+" : "") +
                (IsKeyDown(window, VirtualKey.Menu) ? "Alt+" : "") +
                (IsKeyDown(window, VirtualKey.Shift) ? "Shift+" : "") +
                (IsMetaKeyDown(window) ? "Meta+" : "") + keyName;
        }

        private static bool IsMetaKeyDown(CoreWindow window)
        {
            return IsKeyDown(window, VirtualKey.LeftWindows) || IsKeyDown(window, VirtualKey.RightWindows);
        }

        private static bool IsKeyDown(CoreWindow window, VirtualKey key)
        {
            return (window.GetKeyState(key) & CoreVirtualKeyStates.Down) != 0;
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
            if (!nativeShellReady || !nativeTitleDirty || NativeDocumentTitle.Text == nativeDocumentTitle)
            {
                nativeTitleDirty = false;
                return;
            }
            var title = NativeDocumentTitle.Text;
            nativeTitleDirty = false;
            if (await InvokeEditorShellAsync("renameDocument", title) == "true") nativeDocumentTitle = title;
        }

        private void OnNativeTitleGotFocus(object sender, RoutedEventArgs e)
        {
            NativeDocumentTitle.Foreground = activeInkBrush;
            nativeTitleDirty = false;
        }

        private void OnNativeTitleTextChanged(object sender, TextChangedEventArgs e)
        {
            if (nativeTitleSyncing || NativeDocumentTitle.FocusState == FocusState.Unfocused) return;
            nativeTitleDirty = NativeDocumentTitle.Text != nativeDocumentTitle;
        }

        private async void OnNativeTitleLostFocus(object sender, RoutedEventArgs e)
        {
            NativeDocumentTitle.Foreground = activeInkBrush;
            try { await CommitNativeTitleAsync(); }
            catch (Exception ex) { System.Diagnostics.Debug.WriteLine("Native title: " + ex.Message); }
        }

        private async void OnNativeTitleKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Key != VirtualKey.Enter && e.Key != VirtualKey.Escape) return;
            e.Handled = true;
            try
            {
                if (e.Key == VirtualKey.Escape)
                {
                    nativeTitleSyncing = true;
                    try { NativeDocumentTitle.Text = nativeDocumentTitle; }
                    finally { nativeTitleSyncing = false; }
                    nativeTitleDirty = false;
                }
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
            var toggleWidth = NavigationToggleSlot.Visibility == Visibility.Visible ? NavigationToggleSlot.Width : 0;
            var compact = toggleWidth + menuWidth + NativeQuickActions.DesiredSize.Width + 160 > NativeShell.ActualWidth;
            var ultraCompact = compact && NativeShell.ActualWidth <= 420;
            NativeMenus.Visibility = compact ? Visibility.Collapsed : Visibility.Visible;
            CompactMenuButton.Visibility = compact ? Visibility.Visible : Visibility.Collapsed;
            NativeShell.Padding = new Thickness(0, 0, ultraCompact ? 4 : 6, 0);
            NativeTitleContainer.Margin = ultraCompact ? new Thickness(4, 0, 4, 0) : new Thickness(8, 0, 8, 0);
            NativeTitleContainer.HorizontalAlignment = compact ? HorizontalAlignment.Stretch : HorizontalAlignment.Center;
            NativeDocumentTitle.MinWidth = ultraCompact ? 48 : 72;
            NativeDocumentTitle.MaxWidth = compact ? double.PositiveInfinity : 360;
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

        private JsonObject SetTitleBarTheme(JsonObject payload)
        {
            var theme = GetString(payload, "theme");
            var dark = GetBoolean(payload, "dark") ||
                string.Equals(theme, "dark", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(theme, "night", StringComparison.OrdinalIgnoreCase);
            var palette = GetObject(payload, "palette");
            var accentModeValue = GetString(palette, "accentMode");
            if (!string.IsNullOrEmpty(accentModeValue))
            {
                activeAccentMode = string.Equals(accentModeValue, "system", StringComparison.OrdinalIgnoreCase) ? "system" : "typelle";
            }

            if (nativeShellReady)
            {
                ApplyNativePalette(dark, palette);
            }
            else
            {
                lastThemeDark = dark;
                lastThemePalette = palette;
                activeDarkTheme = dark;
                ApplyTitleBarPalette(dark, palette);
            }

            return new JsonObject
            {
                ["updated"] = JsonValue.CreateBooleanValue(true),
                ["theme"] = JsonValue.CreateStringValue(dark ? "night" : "github")
            };
        }

        private void ApplyTitleBarPalette(bool dark, JsonObject palette)
        {
            palette = palette ?? new JsonObject();
            var highContrast = new AccessibilitySettings().HighContrast;
            var panelColor = ParseColor(GetString(palette, "panel"), dark ? ColorFromRgb(0x36, 0x3b, 0x40) : ColorFromRgb(0xff, 0xff, 0xff));
            var panelAltColor = ParseColor(GetString(palette, "panelAlt"), dark ? ColorFromRgb(0x2e, 0x33, 0x38) : ColorFromRgb(0xfa, 0xfa, 0xfa));
            var inkColor = ParseColor(GetString(palette, "ink"), dark ? ColorFromRgb(0xc8, 0xcc, 0xd0) : ColorFromRgb(0x33, 0x33, 0x33));
            var mutedColor = ParseColor(GetString(palette, "muted"), dark ? ColorFromRgb(0x8d, 0x94, 0x9a) : ColorFromRgb(0x77, 0x77, 0x77));
            var lineColor = ParseColor(GetString(palette, "line"), dark ? ColorFromRgb(0x4a, 0x50, 0x55) : ColorFromRgb(0xe5, 0xe5, 0xe5));
            var lineSoftColor = ParseColor(GetString(palette, "lineSoft"), dark ? ColorFromRgb(0x43, 0x49, 0x4f) : ColorFromRgb(0xee, 0xee, 0xee));
            if (highContrast)
            {
                var uiSettings = new UISettings();
                panelColor = panelAltColor = uiSettings.UIElementColor(UIElementType.Window);
                inkColor = mutedColor = lineColor = lineSoftColor = uiSettings.UIElementColor(UIElementType.WindowText);
            }
            Color effectiveAccent;
            Color effectiveAccentInk;
            ResolveEffectiveAccent(palette, dark, highContrast, out effectiveAccent, out effectiveAccentInk);
            activeAccentColor = effectiveAccent;
            activeAccentInkColor = effectiveAccentInk;
            SyncSharedThemeBrushes(panelColor, panelAltColor, lineColor, lineSoftColor, inkColor, mutedColor, effectiveAccent, effectiveAccentInk);
            ApplyTitleBarPalette(dark, palette, effectiveAccent, effectiveAccentInk, highContrast);
            ApplyActiveMenuAnchorStyle();
            if (NativeInlineToolbar.Visibility == Visibility.Visible) ApplyNativeInlineToolbarPalette(dark);
        }

        private static void ApplyTitleBarPalette(bool dark, JsonObject palette, Color effectiveAccent, Color effectiveAccentInk, bool highContrast)
        {
            var titleBar = ApplicationView.GetForCurrentView().TitleBar;
            if (highContrast)
            {
                titleBar.BackgroundColor = null;
                titleBar.ForegroundColor = null;
                titleBar.InactiveBackgroundColor = null;
                titleBar.InactiveForegroundColor = null;
                titleBar.ButtonBackgroundColor = null;
                titleBar.ButtonForegroundColor = null;
                titleBar.ButtonHoverBackgroundColor = null;
                titleBar.ButtonHoverForegroundColor = null;
                titleBar.ButtonPressedBackgroundColor = null;
                titleBar.ButtonPressedForegroundColor = null;
                titleBar.ButtonInactiveBackgroundColor = null;
                titleBar.ButtonInactiveForegroundColor = null;
                ApplyMobileStatusBarPalette(dark, palette, true);
                return;
            }

            var bg = ParseColor(GetString(palette, "panelAlt"), dark ? ColorFromRgb(0x2e, 0x33, 0x38) : ColorFromRgb(0xfa, 0xfa, 0xfa));
            var fg = ParseColor(GetString(palette, "ink"), dark ? ColorFromRgb(0xc8, 0xcc, 0xd0) : ColorFromRgb(0x33, 0x33, 0x33));
            var inactiveBg = ParseColor(GetString(palette, "panelAlt"), dark ? ColorFromRgb(0x2e, 0x33, 0x38) : ColorFromRgb(0xfa, 0xfa, 0xfa));
            var inactiveFg = ParseColor(GetString(palette, "muted"), dark ? ColorFromRgb(0x8d, 0x94, 0x9a) : ColorFromRgb(0x77, 0x77, 0x77));
            var hoverBg = ParseColor(GetString(palette, "hover"), dark ? ColorFromRgb(0x43, 0x49, 0x4f) : ColorFromRgb(0xf2, 0xf2, 0xf2));

            titleBar.BackgroundColor = bg;
            titleBar.ForegroundColor = fg;
            titleBar.InactiveBackgroundColor = inactiveBg;
            titleBar.InactiveForegroundColor = inactiveFg;
            titleBar.ButtonBackgroundColor = bg;
            titleBar.ButtonForegroundColor = fg;
            titleBar.ButtonHoverBackgroundColor = hoverBg;
            titleBar.ButtonHoverForegroundColor = fg;
            titleBar.ButtonPressedBackgroundColor = effectiveAccent;
            titleBar.ButtonPressedForegroundColor = effectiveAccentInk;
            titleBar.ButtonInactiveBackgroundColor = inactiveBg;
            titleBar.ButtonInactiveForegroundColor = inactiveFg;
            ApplyMobileStatusBarPalette(dark, palette, false);
        }

        private static void ApplyMobileStatusBarPalette(bool dark, JsonObject palette, bool highContrast)
        {
            if (!Windows.Foundation.Metadata.ApiInformation.IsTypePresent("Windows.UI.ViewManagement.StatusBar")) return;
            try
            {
                var statusBar = StatusBar.GetForCurrentView();
                if (statusBar == null) return;
                if (highContrast)
                {
                    var uiSettings = new UISettings();
                    statusBar.BackgroundColor = uiSettings.UIElementColor(UIElementType.Window);
                    statusBar.ForegroundColor = uiSettings.UIElementColor(UIElementType.WindowText);
                    statusBar.BackgroundOpacity = 1.0;
                    return;
                }
                var bg = ParseColor(GetString(palette, "panelAlt"), dark ? ColorFromRgb(0x2e, 0x33, 0x38) : ColorFromRgb(0xfa, 0xfa, 0xfa));
                var fg = ParseColor(GetString(palette, "ink"), dark ? ColorFromRgb(0xc8, 0xcc, 0xd0) : ColorFromRgb(0x33, 0x33, 0x33));
                statusBar.BackgroundColor = bg;
                statusBar.ForegroundColor = fg;
                statusBar.BackgroundOpacity = 1.0;
            }
            catch (Exception ex)
            {
                System.Diagnostics.Debug.WriteLine("Mobile status bar palette: " + ex.Message);
            }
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

            var files = await picker.PickMultipleFilesAsync();
            if (files == null || files.Count == 0)
                return new JsonObject { ["canceled"] = JsonValue.CreateBooleanValue(true) };

            foreach (var file in files)
                await App.ShowDocumentWindowAsync(new App.DocumentWindow { File = file });
            return new JsonObject { ["openedInWindow"] = JsonValue.CreateBooleanValue(true) };
        }

        private async Task<JsonObject> OpenRecentMarkdownAsync(string token, bool newWindow)
        {
            var result = new JsonObject();

            if (string.IsNullOrWhiteSpace(token))
            {
                result["canceled"] = JsonValue.CreateBooleanValue(true);
                return result;
            }

            var file = token == currentMarkdownToken && currentMarkdownFile != null ? currentMarkdownFile :
                await StorageApplicationPermissions.MostRecentlyUsedList.GetFileAsync(token);
            if (newWindow)
            {
                await App.ShowDocumentWindowAsync(new App.DocumentWindow { File = file, Token = token });
                return new JsonObject { ["openedInWindow"] = JsonValue.CreateBooleanValue(true) };
            }
            return CreateDocumentOpenOffer(file, token);
        }

        private JsonObject ReloadCurrentMarkdown()
        {
            var file = currentMarkdownFile;
            if (file == null)
                return new JsonObject { ["available"] = JsonValue.CreateBooleanValue(false) };
            return CreateDocumentOpenOffer(file, currentMarkdownToken);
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
                request.Data.Properties.Description = App.GetProductString("ShareDescription");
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
                    // The text and any HTML content remain available if file creation fails.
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
            await CachedFileWrite.WriteTextAsync(file, markdown ?? string.Empty);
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

        private JsonObject CreateDocumentOpenOffer(StorageFile file, string token)
        {
            var requestId = Guid.NewGuid().ToString("N");
            documentOpenRequests.Add(requestId, new DocumentOpenRequest { File = file, Token = token });
            return new JsonObject
            {
                ["requestId"] = JsonValue.CreateStringValue(requestId),
                ["fileName"] = JsonValue.CreateStringValue(file.Name),
                ["token"] = JsonValue.CreateStringValue(token)
            };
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
            StorageFile file = null;
            var hasCached = !string.IsNullOrEmpty(token) && pendingSavedFiles.TryGetValue(token, out file);
            if (hasCached) pendingSavedFiles.Remove(token);
            if (!accepted) return new JsonObject();
            var generation = ++fileBindingGeneration;
            if (!hasCached)
            {
                file = string.IsNullOrEmpty(token) ? null : token == currentMarkdownToken ? currentMarkdownFile :
                    await StorageApplicationPermissions.MostRecentlyUsedList.GetFileAsync(token);
            }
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
                var recentToken = pendingActivatedToken ?? AddToRecentFiles(file);
                pendingActivatedToken = null;
                if (!await OfferDocumentAsync(file, file.Name, string.Empty, recentToken))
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
            StorageFile file;
            string previousToken = null;
            if (saveAs)
            {
                var extension = new[] { ".md", ".markdown", ".txt" }.Contains(preferredExtension) ? preferredExtension : ".md";
                file = await PickSaveFileAsync(title, extension, "Markdown document", new[] { ".md", ".markdown", ".txt" });
                if (file == null)
                {
                    await CachedFileWrite.LogDiagnosticEventAsync("PickSaveFileAsync returned null (canceled or picker rejected)");
                    return new JsonObject { ["canceled"] = JsonValue.CreateBooleanValue(true) };
                }
            }
            else
            {
                previousToken = token ?? currentMarkdownToken;
                file = previousToken == currentMarkdownToken ? currentMarkdownFile :
                    (string.IsNullOrEmpty(previousToken) ? null : await StorageApplicationPermissions.MostRecentlyUsedList.GetFileAsync(previousToken));
                if (file == null) throw new InvalidOperationException("No Markdown save target was supplied.");
            }

            JsonObject result;
            try
            {
                result = await WriteTextToFileAsync(file, text);
            }
            catch (Exception ex)
            {
                await CachedFileWrite.LogDiagnosticEventAsync(string.Format(
                    "SaveMarkdownAsync threw (saveAs={0}, hr=0x{1:X8}): {2}",
                    saveAs,
                    ex.HResult,
                    ex.Message));
                throw;
            }
            if (GetBoolean(result, "complete"))
            {
                var savedToken = await RefreshRecentFileAsync(file, previousToken);
                result["token"] = JsonValue.CreateStringValue(savedToken);
                if (pendingSavedFiles.Count > 16) pendingSavedFiles.Clear();
                pendingSavedFiles[savedToken] = file;
            }
            else
            {
                await CachedFileWrite.LogDiagnosticEventAsync(string.Format(
                    "SaveMarkdownAsync incomplete (saveAs={0}, status={1})",
                    saveAs,
                    GetString(result, "status")));
            }
            return result;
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

        private StorageFile lastExportFile;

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
            var status = await CachedFileWrite.WriteTextAsync(file, text);
            var complete = CachedFileWrite.IsComplete(status);
            var result = new JsonObject
            {
                ["canceled"] = JsonValue.CreateBooleanValue(false),
                ["complete"] = JsonValue.CreateBooleanValue(complete)
            };
            if (complete) result["fileName"] = JsonValue.CreateStringValue(file.Name);
            else result["status"] = JsonValue.CreateStringValue(status.ToString());
            return result;
        }

        private static async Task<string> RefreshRecentFileAsync(StorageFile file, string token)
        {
            var recent = StorageApplicationPermissions.MostRecentlyUsedList;
            if (string.IsNullOrEmpty(token) || !recent.ContainsItem(token)) return recent.Add(file, file.Name);

            // Keep outstanding opens valid and update the entry with the
            // provider's post-completion file, which may have been renamed.
            recent.AddOrReplace(token, file, file.Name);
            // Access the item without prompting if replacement alone did
            // not move it to the front. A recency failure cannot undo I/O.
            try
            {
                if (recent.Entries.FirstOrDefault().Token != token)
                    await recent.GetFileAsync(token, AccessCacheOptions.DisallowUserInput);
            }
            catch (Exception error) { System.Diagnostics.Debug.WriteLine("Recent file access time: " + error.Message); }
            return recent.ContainsItem(token) ? token : recent.Add(file, file.Name);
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

        private void ShowLoadingStatus()
        {
            StartupFade.Stop();
            StatusTitle.Visibility = Visibility.Collapsed;
            StatusDetails.Visibility = Visibility.Collapsed;
            StatusText.Text = App.GetNativeString("StartupLoading");
            StatusProgress.Visibility = Visibility.Visible;
            StatusOverlay.Visibility = Visibility.Visible;
            StatusProgress.IsActive = ShouldAnimateMotion();
        }

        private async Task LoadStartupMarkAsync()
        {
            try
            {
                var path = Path.Combine(Package.Current.InstalledLocation.Path, "www", "brand", "typelle-mark.png");
                var file = await StorageFile.GetFileFromPathAsync(path);
                var mark = new BitmapImage();
                using (var stream = await file.OpenReadAsync())
                {
                    await mark.SetSourceAsync(stream);
                }
                StatusMark.Source = mark;
            }
            catch (Exception ex)
            {
                StatusMarkPlate.Visibility = Visibility.Collapsed;
                System.Diagnostics.Debug.WriteLine("Could not load the startup mark: " + ex.Message);
            }
        }

        private void DismissLoadingStatus()
        {
            if (StatusProgress.Visibility != Visibility.Visible) return;

            if (ShouldAnimateMotion()) StartupFade.Begin();
            else HideLoadingStatus();
        }

        private void OnStartupFadeCompleted(object sender, object e)
        {
            HideLoadingStatus();
        }

        private void HideLoadingStatus()
        {
            StatusProgress.IsActive = false;
            StatusProgress.Visibility = Visibility.Collapsed;
            StatusOverlay.Visibility = Visibility.Collapsed;
            StartupFade.Stop();
        }

        private void ShowStartupFailure(string details)
        {
            ShowStatus(App.GetProductString("StartupFailureMessage"));
            StatusTitle.Text = App.GetNativeString("StartupFailureTitle");
            StatusTitle.Visibility = Visibility.Visible;
            StatusDetails.Text = details;
            StatusDetails.Visibility = Visibility.Visible;
        }

        internal void ShowStatus(string message)
        {
            StartupFade.Stop();
            StatusProgress.IsActive = false;
            StatusProgress.Visibility = Visibility.Collapsed;
            StatusTitle.Visibility = Visibility.Collapsed;
            StatusDetails.Visibility = Visibility.Collapsed;
            StatusText.Text = message;
            StatusOverlay.Visibility = Visibility.Visible;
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

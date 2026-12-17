using System;
using System.Collections.Generic;
using System.Globalization;
using Windows.Data.Json;
using Windows.System;
using Windows.UI;
using Windows.UI.Text;
using Windows.UI.ViewManagement;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Automation;
using Windows.UI.Xaml.Controls;
using Windows.UI.Xaml.Input;
using Windows.UI.Xaml.Media;

namespace MarkdownStudio.Uwp
{
    public sealed class ShortcutChangeEventArgs : EventArgs
    {
        public string Id { get; private set; }
        public string Shortcut { get; private set; }

        internal ShortcutChangeEventArgs(string id, string shortcut)
        {
            Id = id;
            Shortcut = shortcut;
        }
    }

    public sealed partial class ShortcutsPane : UserControl
    {
        private sealed class ShortcutRow
        {
            public string Id;
            public string Shortcut;
            public string DefaultShortcut;
            public bool Customized;
            public Button Button;
            public TextBlock Label;
            public TextBlock Key;
            public Border KeyBadge;
            public TextBlock CustomTag;
            public Border CustomBadge;
        }

        private sealed class ShortcutGroup
        {
            public StackPanel Panel;
            public TextBlock Label;
            public Border HeaderDivider;
            public readonly List<ShortcutRow> Rows = new List<ShortcutRow>();
        }

        private readonly List<ShortcutGroup> groups = new List<ShortcutGroup>();
        private readonly Dictionary<string, ShortcutRow> rows = new Dictionary<string, ShortcutRow>(StringComparer.Ordinal);
        private string unassignedLabel;
        private string customizedLabel;
        private string capturingId;
        private double returnScrollOffset;
        private bool touchDensity;
        private bool lastDark;
        private JsonObject lastPalette;

        public event EventHandler CloseRequested;
        public event EventHandler ResetRequested;
        public event EventHandler<ShortcutChangeEventArgs> ShortcutChanged;

        public ShortcutsPane()
        {
            InitializeComponent();
            // Button class handling can consume Space before normal routed handlers.
            AddHandler(KeyDownEvent, new KeyEventHandler(OnPaneKeyDown), true);
        }

        public void Open(JsonObject model)
        {
            capturingId = null;
            CaptureScroll.Visibility = Visibility.Collapsed;
            BrowseGrid.Visibility = Visibility.Visible;
            groups.Clear();
            rows.Clear();
            GroupContent.Children.Clear();
            SearchBox.Text = string.Empty;
            ApplyModel(model);
            SetTouchDensity(touchDensity);
            UpdateResponsiveLayout(ActualWidth);
            ContentScroll.ChangeView(null, 0, null, true);
        }

        public void SetTouchDensity(bool touch)
        {
            touchDensity = touch;
            SearchBox.MinHeight = touch ? 40 : 34;
            ResetButton.MinHeight = touch ? 40 : 34;
            foreach (var row in rows.Values)
            {
                row.Button.MinHeight = touch ? 44 : 38;
            }
        }

        private void OnPaneSizeChanged(object sender, SizeChangedEventArgs e)
        {
            UpdateResponsiveLayout(e.NewSize.Width);
        }

        private void UpdateResponsiveLayout(double width)
        {
            var narrow = width > 0 && width < 540;
            HeaderBorder.Padding = narrow ? new Thickness(4, 4, 12, 4) : new Thickness(8, 4, 20, 4);
            SearchBox.Margin = narrow ? new Thickness(12, 10, 12, 6) : new Thickness(16, 12, 16, 8);
            ContentScroll.Margin = narrow ? new Thickness(8, 0, 8, 0) : new Thickness(16, 0, 16, 0);
            FooterBorder.Padding = narrow ? new Thickness(12, 8, 12, 8) : new Thickness(20, 10, 20, 10);
            CaptureScroll.Margin = narrow ? new Thickness(10, 0, 10, 0) : new Thickness(16, 0, 16, 0);
            CaptureCard.Padding = narrow ? new Thickness(14) : new Thickness(20);
        }

        public void ApplyModel(JsonObject model)
        {
            if (model.GetNamedNumber("version", 0) != 1) throw new InvalidOperationException("Unsupported native shortcuts contract.");
            var dark = model.GetNamedBoolean("dark", false);
            RequestedTheme = dark ? ElementTheme.Dark : ElementTheme.Light;
            Language = Read(model, "language");
            PaneTitle.Text = Read(model, "title");
            AutomationProperties.SetName(this, PaneTitle.Text);
            var closeLabel = Read(model, "closeLabel");
            AutomationProperties.SetName(CloseButton, closeLabel);
            ToolTipService.SetToolTip(CloseButton, closeLabel);
            SearchBox.PlaceholderText = Read(model, "searchLabel");
            AutomationProperties.SetName(SearchBox, SearchBox.PlaceholderText);
            ResetText.Text = Read(model, "resetLabel");
            AutomationProperties.SetName(ResetButton, ResetText.Text);
            var canReset = model.GetNamedBoolean("canReset", false);
            if (!canReset && ResetButton.FocusState != FocusState.Unfocused) FocusInitialControl();
            ResetButton.IsEnabled = canReset;
            NoResults.Text = Read(model, "noResults");
            CaptureTitle.Text = Read(model, "rebindLabel");
            CapturePrompt.Text = Read(model, "capturingLabel");
            ClearText.Text = Read(model, "clearLabel");
            CancelText.Text = Read(model, "cancelLabel");
            AutomationProperties.SetName(ClearButton, ClearText.Text);
            AutomationProperties.SetName(CancelButton, CancelText.Text);
            unassignedLabel = Read(model, "unassignedLabel");
            customizedLabel = Read(model, "customizedLabel");

            var specs = model.GetNamedArray("groups");
            string focusedRowId = null;
            var savedOffset = ContentScroll.VerticalOffset;
            var rebuild = !HasSameRows(specs);
            if (rebuild)
            {
                foreach (var row in rows.Values)
                {
                    if (row.Button.FocusState != FocusState.Unfocused) focusedRowId = row.Id;
                }
                BuildGroups(specs);
            }
            for (var groupIndex = 0; groupIndex < specs.Count; groupIndex++)
            {
                var spec = specs[groupIndex].GetObject();
                var group = groups[groupIndex];
                group.Label.Text = Read(spec, "label");
                var commands = spec.GetNamedArray("commands");
                for (var rowIndex = 0; rowIndex < commands.Count; rowIndex++)
                {
                    var command = commands[rowIndex].GetObject();
                    var row = group.Rows[rowIndex];
                    row.Label.Text = Read(command, "label");
                    row.Shortcut = Read(command, "shortcut");
                    row.DefaultShortcut = Read(command, "defaultShortcut");
                    row.Customized = command.GetNamedBoolean("customized",
                        !string.Equals(row.Shortcut, row.DefaultShortcut, StringComparison.OrdinalIgnoreCase));
                    row.Key.Text = DisplayShortcut(row);
                    row.CustomTag.Text = customizedLabel ?? string.Empty;
                    row.CustomBadge.Visibility = row.Customized && !string.IsNullOrEmpty(customizedLabel)
                        ? Visibility.Visible
                        : Visibility.Collapsed;
                    var aria = row.Label.Text + " " + row.Key.Text;
                    if (row.Customized && !string.IsNullOrEmpty(customizedLabel)) aria += " " + customizedLabel;
                    AutomationProperties.SetName(row.Button, aria);
                    AutomationProperties.SetHelpText(row.Button, CaptureTitle.Text);
                }
            }

            ApplyPalette(dark, model.GetNamedObject("palette", new JsonObject()));
            FilterGroups();
            if (capturingId != null)
            {
                ShortcutRow row;
                if (rows.TryGetValue(capturingId, out row)) UpdateCapture(row);
                else EndCapture();
            }
            else if (rebuild && Visibility == Visibility.Visible)
            {
                BrowseGrid.UpdateLayout();
                ContentScroll.ChangeView(null, savedOffset, null, true);
                if (focusedRowId != null) FocusRow(focusedRowId);
            }
        }

        public void FocusInitialControl()
        {
            CloseButton.Focus(FocusState.Programmatic);
        }

        public void RequestBack()
        {
            if (capturingId != null) EndCapture();
            else CloseRequested?.Invoke(this, EventArgs.Empty);
        }

        private static string Read(JsonObject value, string name)
        {
            return value.GetNamedString(name, string.Empty);
        }

        private bool HasSameRows(JsonArray specs)
        {
            if (groups.Count != specs.Count) return false;
            for (var groupIndex = 0; groupIndex < specs.Count; groupIndex++)
            {
                var commands = specs[groupIndex].GetObject().GetNamedArray("commands");
                var groupRows = groups[groupIndex].Rows;
                if (groupRows.Count != commands.Count) return false;
                for (var index = 0; index < commands.Count; index++)
                {
                    if (groupRows[index].Id != Read(commands[index].GetObject(), "id")) return false;
                }
            }
            return true;
        }

        private void BuildGroups(JsonArray specs)
        {
            groups.Clear();
            rows.Clear();
            GroupContent.Children.Clear();
            var ghostStyle = FindAppStyle("TypelleGhostButtonStyle");
            foreach (var groupValue in specs)
            {
                var group = new ShortcutGroup
                {
                    Panel = new StackPanel { Margin = new Thickness(0, 0, 0, 14) },
                    Label = new TextBlock
                    {
                        FontSize = 11.5,
                        FontWeight = FontWeights.SemiBold,
                        CharacterSpacing = 55,
                        TextWrapping = TextWrapping.Wrap,
                        Margin = new Thickness(0, 10, 0, 6)
                    },
                    HeaderDivider = new Border
                    {
                        Height = 1,
                        Margin = new Thickness(0, 0, 0, 4)
                    }
                };
                group.Panel.Children.Add(group.Label);
                group.Panel.Children.Add(group.HeaderDivider);
                foreach (var command in groupValue.GetObject().GetNamedArray("commands"))
                {
                    var row = CreateRow(Read(command.GetObject(), "id"), ghostStyle);
                    rows.Add(row.Id, row);
                    group.Rows.Add(row);
                    group.Panel.Children.Add(row.Button);
                }
                groups.Add(group);
                GroupContent.Children.Add(group.Panel);
            }
        }

        private ShortcutRow CreateRow(string id, Style ghostStyle)
        {
            var label = new TextBlock
            {
                FontSize = 13.5,
                TextWrapping = TextWrapping.Wrap,
                VerticalAlignment = VerticalAlignment.Center
            };
            var customTag = new TextBlock
            {
                FontSize = 10.5,
                FontWeight = FontWeights.SemiBold,
                VerticalAlignment = VerticalAlignment.Center
            };
            var customBadge = new Border
            {
                CornerRadius = new CornerRadius(0),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(5, 1, 5, 1),
                Margin = new Thickness(8, 0, 6, 0),
                VerticalAlignment = VerticalAlignment.Center,
                Visibility = Visibility.Collapsed,
                Child = customTag
            };
            var key = new TextBlock
            {
                FontFamily = new FontFamily("Consolas"),
                FontSize = 12,
                TextWrapping = TextWrapping.Wrap,
                TextAlignment = TextAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center
            };
            var keyBadge = new Border
            {
                CornerRadius = new CornerRadius(0),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(8, 3, 8, 3),
                Margin = new Thickness(0),
                VerticalAlignment = VerticalAlignment.Center,
                MaxWidth = 170,
                Child = key
            };
            var badges = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(8, 0, 0, 0)
            };
            badges.Children.Add(customBadge);
            badges.Children.Add(keyBadge);
            var content = new Grid();
            content.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            content.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            content.Children.Add(label);
            Grid.SetColumn(badges, 1);
            content.Children.Add(badges);
            var button = new Button
            {
                Style = ghostStyle,
                Content = content,
                HorizontalAlignment = HorizontalAlignment.Stretch,
                HorizontalContentAlignment = HorizontalAlignment.Stretch,
                MinHeight = touchDensity ? 44 : 38,
                Padding = new Thickness(10, 6, 14, 6),
                Margin = new Thickness(0, 0, 0, 2)
            };
            AutomationProperties.SetAutomationId(button, "NativeShortcutsRow-" + id);
            var row = new ShortcutRow
            {
                Id = id,
                Button = button,
                Label = label,
                Key = key,
                KeyBadge = keyBadge,
                CustomTag = customTag,
                CustomBadge = customBadge
            };
            button.Click += (sender, args) => BeginCapture(row);
            return row;
        }

        private string DisplayShortcut(ShortcutRow row)
        {
            return string.IsNullOrEmpty(row.Shortcut) ? unassignedLabel : row.Shortcut;
        }

        private void FilterGroups()
        {
            var query = SearchBox.Text.Trim();
            var anyMatch = false;
            foreach (var group in groups)
            {
                var groupMatch = Matches(group.Label.Text, query);
                var visible = false;
                foreach (var row in group.Rows)
                {
                    var rowMatch = groupMatch || Matches(row.Label.Text, query) || Matches(row.Key.Text, query) ||
                        Matches(row.DefaultShortcut, query);
                    row.Button.Visibility = rowMatch ? Visibility.Visible : Visibility.Collapsed;
                    visible |= rowMatch;
                }
                group.Panel.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
                anyMatch |= visible;
            }
            NoResults.Visibility = anyMatch ? Visibility.Collapsed : Visibility.Visible;
        }

        private static bool Matches(string value, string query)
        {
            return value.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private void OnSearchChanged(AutoSuggestBox sender, AutoSuggestBoxTextChangedEventArgs e)
        {
            FilterGroups();
            ContentScroll.ChangeView(null, 0, null, true);
        }

        private void BeginCapture(ShortcutRow row)
        {
            capturingId = row.Id;
            returnScrollOffset = ContentScroll.VerticalOffset;
            UpdateCapture(row);
            CaptureScroll.Visibility = Visibility.Visible;
            BrowseGrid.Visibility = Visibility.Collapsed;
            CaptureTarget.Focus(FocusState.Keyboard);
        }

        private void UpdateCapture(ShortcutRow row)
        {
            CaptureCommand.Text = row.Label.Text;
            CaptureShortcut.Text = DisplayShortcut(row);
            ClearButton.IsEnabled = !string.IsNullOrEmpty(row.Shortcut);
            AutomationProperties.SetName(CaptureTarget, CaptureCommand.Text + " " + CapturePrompt.Text);
        }

        private void EndCapture()
        {
            var id = capturingId;
            capturingId = null;
            BrowseGrid.Visibility = Visibility.Visible;
            CaptureScroll.Visibility = Visibility.Collapsed;
            BrowseGrid.UpdateLayout();
            ContentScroll.ChangeView(null, returnScrollOffset, null, true);
            FocusRow(id);
        }

        private void FocusRow(string id)
        {
            ShortcutRow row;
            if (id == null || !rows.TryGetValue(id, out row) || row.Button.Visibility != Visibility.Visible ||
                !row.Button.Focus(FocusState.Programmatic)) FocusInitialControl();
        }

        private void CommitCapture(string shortcut)
        {
            if (capturingId == null) return;
            var change = new ShortcutChangeEventArgs(capturingId, shortcut);
            EndCapture();
            ShortcutChanged?.Invoke(this, change);
        }

        private void OnPaneKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Key == VirtualKey.Escape)
            {
                e.Handled = true;
                RequestBack();
                return;
            }
            if (capturingId == null || CaptureTarget.FocusState == FocusState.Unfocused || !IsCaptureKey(e.Key)) return;
            var shortcut = MainPage.GetShortcutChord(e.Key);
            if (shortcut.IndexOf('+') < 0) return;
            e.Handled = true;
            CommitCapture(shortcut);
        }

        private static bool IsCaptureKey(VirtualKey key)
        {
            var code = (int)key;
            return key == VirtualKey.Space ||
                (code >= (int)VirtualKey.A && code <= (int)VirtualKey.Z) ||
                (code >= (int)VirtualKey.Number0 && code <= (int)VirtualKey.Number9) ||
                (code >= (int)VirtualKey.F1 && code <= (int)VirtualKey.F12);
        }

        private void OnCloseClick(object sender, RoutedEventArgs e)
        {
            CloseRequested?.Invoke(this, EventArgs.Empty);
        }

        private void OnResetClick(object sender, RoutedEventArgs e)
        {
            ResetRequested?.Invoke(this, EventArgs.Empty);
        }

        private void OnClearClick(object sender, RoutedEventArgs e)
        {
            CommitCapture(string.Empty);
        }

        private void OnCancelClick(object sender, RoutedEventArgs e)
        {
            EndCapture();
        }

        internal void RefreshPalette()
        {
            if (lastPalette != null) ApplyPalette(lastDark, lastPalette);
        }

        private void ApplyPalette(bool dark, JsonObject palette)
        {
            lastDark = dark;
            lastPalette = palette;
            var bg = ReadColor(palette, "bg", dark ? Colors.Black : Colors.White);
            var panel = ReadColor(palette, "panel", bg);
            var panelAlt = ReadColor(palette, "panelAlt", panel);
            var ink = ReadColor(palette, "ink", dark ? Colors.White : Colors.Black);
            var muted = ReadColor(palette, "muted", ink);
            var line = ReadColor(palette, "line", Color.FromArgb(0x44, ink.R, ink.G, ink.B));
            var lineSoft = ReadColor(palette, "lineSoft", Color.FromArgb(0x22, ink.R, ink.G, ink.B));
            var highContrast = new AccessibilitySettings().HighContrast;
            if (highContrast)
            {
                var settings = new UISettings();
                bg = panel = panelAlt = settings.UIElementColor(UIElementType.Window);
                ink = muted = line = lineSoft = settings.UIElementColor(UIElementType.WindowText);
            }
            var inkBrush = new SolidColorBrush(ink);
            var mutedBrush = new SolidColorBrush(muted);
            var panelBrush = new SolidColorBrush(panel);
            var rowBrush = new SolidColorBrush(panelAlt);
            var lineBrush = new SolidColorBrush(line);
            var softLineBrush = new SolidColorBrush(lineSoft);
            var transparentBrush = new SolidColorBrush(Colors.Transparent);

            RootGrid.Background = new SolidColorBrush(bg);
            HeaderBorder.Background = FooterBorder.Background = rowBrush;
            CaptureCard.Background = panelBrush;
            HeaderBorder.BorderBrush = FooterBorder.BorderBrush = CaptureCard.BorderBrush = lineBrush;
            CaptureKeyBadge.Background = rowBrush;
            CaptureKeyBadge.BorderBrush = lineBrush;
            PaneTitle.Foreground = CaptureTitle.Foreground = CaptureCommand.Foreground = CaptureShortcut.Foreground = inkBrush;
            NoResults.Foreground = mutedBrush;

            if (highContrast)
            {
                SearchBox.ClearValue(Control.ForegroundProperty);
                CloseButton.ClearValue(Control.ForegroundProperty);
            }
            else
            {
                SearchBox.Foreground = inkBrush;
                CloseButton.Foreground = inkBrush;
            }
            ApplyControlPalette(ResetButton, highContrast, panelBrush, lineBrush, inkBrush);
            ApplyControlPalette(CaptureTarget, highContrast, rowBrush, lineBrush, inkBrush);
            ApplyControlPalette(ClearButton, highContrast, rowBrush, lineBrush, inkBrush);
            ApplyControlPalette(CancelButton, highContrast, rowBrush, lineBrush, inkBrush);

            var accentColor = ReadColor(palette, "accent", dark ? Color.FromArgb(0xff, 0x4e, 0x9a, 0xcf) : Color.FromArgb(0xff, 0x41, 0x83, 0xc4));
            var appAccent = Application.Current != null && Application.Current.Resources.ContainsKey("TypelleAccentBrush")
                ? Application.Current.Resources["TypelleAccentBrush"] as SolidColorBrush
                : null;
            if (appAccent != null) accentColor = appAccent.Color;
            var accentBrush = new SolidColorBrush(accentColor);
            var accentTintBrush = new SolidColorBrush(Color.FromArgb(dark ? (byte)0x26 : (byte)0x16, accentColor.R, accentColor.G, accentColor.B));
            SolidColorBrush highlightBrush = null;
            if (highContrast)
            {
                highlightBrush = new SolidColorBrush(new UISettings().UIElementColor(UIElementType.Highlight));
            }

            foreach (var group in groups)
            {
                group.Label.Foreground = mutedBrush;
                group.HeaderDivider.Background = softLineBrush;
                foreach (var row in group.Rows)
                {
                    if (highContrast)
                    {
                        row.Button.ClearValue(Control.BackgroundProperty);
                        row.Button.ClearValue(Control.ForegroundProperty);
                        row.KeyBadge.ClearValue(Border.BackgroundProperty);
                        row.CustomBadge.ClearValue(Border.BackgroundProperty);
                        if (row.Customized)
                        {
                            row.KeyBadge.BorderBrush = highlightBrush;
                            row.CustomBadge.BorderBrush = highlightBrush;
                            row.CustomTag.Foreground = highlightBrush;
                            row.Key.FontWeight = FontWeights.SemiBold;
                        }
                        else
                        {
                            row.KeyBadge.ClearValue(Border.BorderBrushProperty);
                            row.CustomBadge.ClearValue(Border.BorderBrushProperty);
                            row.CustomTag.ClearValue(TextBlock.ForegroundProperty);
                            row.Key.FontWeight = FontWeights.Normal;
                        }
                        row.Key.Foreground = string.IsNullOrEmpty(row.Shortcut) ? mutedBrush : inkBrush;
                    }
                    else
                    {
                        row.Button.Background = transparentBrush;
                        row.Button.Foreground = inkBrush;
                        if (row.Customized)
                        {
                            row.KeyBadge.BorderBrush = accentBrush;
                            row.KeyBadge.Background = accentTintBrush;
                            row.Key.FontWeight = FontWeights.SemiBold;
                            row.Key.Foreground = string.IsNullOrEmpty(row.Shortcut) ? accentBrush : inkBrush;
                            row.CustomBadge.BorderBrush = accentBrush;
                            row.CustomBadge.Background = accentTintBrush;
                            row.CustomTag.Foreground = accentBrush;
                        }
                        else
                        {
                            row.KeyBadge.BorderBrush = lineBrush;
                            row.KeyBadge.Background = rowBrush;
                            row.Key.FontWeight = FontWeights.Normal;
                            row.Key.Foreground = string.IsNullOrEmpty(row.Shortcut) ? mutedBrush : inkBrush;
                            row.CustomBadge.BorderBrush = lineBrush;
                            row.CustomBadge.Background = rowBrush;
                            row.CustomTag.Foreground = mutedBrush;
                        }
                    }
                }
            }
        }

        private static void ApplyControlPalette(Control control, bool highContrast, Brush bg, Brush border, Brush fg)
        {
            if (control == null) return;
            if (highContrast)
            {
                control.ClearValue(Control.BackgroundProperty);
                control.ClearValue(Control.BorderBrushProperty);
                control.ClearValue(Control.ForegroundProperty);
            }
            else
            {
                control.Background = bg;
                control.BorderBrush = border;
                control.Foreground = fg;
            }
        }

        private static Style FindAppStyle(string key)
        {
            object style;
            return Application.Current != null && Application.Current.Resources.TryGetValue(key, out style)
                ? style as Style
                : null;
        }

        private static Color ReadColor(JsonObject palette, string key, Color fallback)
        {
            var value = Read(palette, key);
            uint rgb;
            if (value.Length != 7 || value[0] != '#' ||
                !uint.TryParse(value.Substring(1), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out rgb)) return fallback;
            return Color.FromArgb(0xff, (byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb);
        }
    }
}

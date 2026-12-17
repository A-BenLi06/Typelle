using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Windows.ApplicationModel.DataTransfer;
using Windows.Data.Json;
using Windows.System;
using Windows.UI;
using Windows.UI.ViewManagement;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Automation;
using Windows.UI.Xaml.Controls;
using Windows.UI.Xaml.Input;
using Windows.UI.Xaml.Media;

namespace MarkdownStudio.Uwp
{
    public sealed class InspectorSummaryActionEventArgs : EventArgs
    {
        internal InspectorSummaryActionEventArgs(string id, string value)
        {
            Id = id;
            Value = value;
        }

        public string Id { get; private set; }
        public string Value { get; private set; }
    }

    public sealed partial class InspectorSummaryPane : UserControl
    {
        private readonly List<Button> recentButtons = new List<Button>();
        private SolidColorBrush ink;
        private SolidColorBrush muted;
        private SolidColorBrush lineSoftBrush;
        private string recentState;
        private string metadataState;
        private string colors;
        private bool narrow;
        private bool touchDensity;
        private JsonArray recentItemsCache = new JsonArray();
        private string openLabel = string.Empty;
        private string copyNameLabel = string.Empty;
        private string clearLabel = string.Empty;
        private string copyValueLabel = string.Empty;
        private string copyFieldLabel = string.Empty;
        private Color menuBg = Colors.White;
        private Color menuBorder = Colors.Gray;
        private Color menuInk = Colors.Black;
        private Color menuSep = Colors.LightGray;
        private bool menuDark;
        private bool menuHighContrast;
        private JsonObject lastPalette;
        private bool lastDark;

        public InspectorSummaryPane()
        {
            InitializeComponent();
        }

        public void SetTouchDensity(bool touch)
        {
            var changed = touchDensity != touch;
            touchDensity = touch;
            SearchHeaderBorder.MinHeight = touch ? 44 : 36;
            SearchButton.MinHeight = touch ? 36 : 28;
            CloseButton.MinHeight = touch ? 36 : 28;
            ClearButton.MinWidth = touch ? 36 : 26;
            ClearButton.MinHeight = touch ? 36 : 26;
            ReferencesButton.MinHeight = touch ? 42 : 32;
            if (changed && ink != null && muted != null && recentItemsCache.Count > 0)
            {
                ApplyRecent(recentItemsCache);
            }
        }

        public event EventHandler<InspectorSummaryActionEventArgs> ActionRequested;

        public void ApplyModel(JsonObject model)
        {
            if (model.GetNamedNumber("version", 0) != 1) return;
            narrow = model.GetNamedBoolean("narrow", false);
            CloseButton.Visibility = narrow ? Visibility.Visible : Visibility.Collapsed;
            CloseButton.Content = Read(model, "closeLabel");
            var searchLabel = Read(model, "searchLabel");
            SearchButtonText.Text = searchLabel;
            AutomationProperties.SetName(SearchButton, searchLabel);
            var referencesLabel = Read(model, "referencesLabel");
            ReferencesButtonText.Text = referencesLabel;
            AutomationProperties.SetName(ReferencesButton, referencesLabel);
            RecentHeading.Text = Read(model, "recentLabel");
            RecentEmpty.Text = Read(model, "recentEmpty");
            MetadataHeading.Text = Read(model, "metadataLabel");
            MetadataEmpty.Text = Read(model, "metadataEmpty");
            openLabel = Read(model, "openLabel");
            copyNameLabel = Read(model, "copyNameLabel");
            copyValueLabel = Read(model, "copyValueLabel");
            copyFieldLabel = Read(model, "copyFieldLabel");
            var clear = Read(model, "clearLabel");
            clearLabel = clear;
            AutomationProperties.SetName(ClearButton, clear);
            ToolTipService.SetToolTip(ClearButton, clear);
            var language = Read(model, "language");
            if (!string.IsNullOrEmpty(language)) Language = language;

            var dark = model.GetNamedBoolean("dark", false);
            var palette = model.GetNamedObject("palette", new JsonObject());
            var colorKey = dark.ToString() + palette.Stringify();
            var colorsChanged = colors != colorKey;
            if (colorsChanged)
            {
                colors = colorKey;
                ApplyPalette(palette, dark);
            }

            var items = model.GetNamedArray("items", new JsonArray());
            recentItemsCache = items;
            var itemState = items.Stringify();
            if (colorsChanged || recentState != itemState)
            {
                recentState = itemState;
                ApplyRecent(items);
            }

            var fields = model.GetNamedArray("fields", new JsonArray());
            var fieldState = fields.Stringify();
            if (colorsChanged || metadataState != fieldState)
            {
                metadataState = fieldState;
                ApplyMetadata(fields);
            }
        }

        public void FocusRecent()
        {
            (recentButtons.FirstOrDefault() ?? SearchButton).Focus(FocusState.Programmatic);
        }

        public bool RequestBack()
        {
            if (!narrow) return false;
            InvokeAction("close", string.Empty);
            return true;
        }

        private void ApplyRecent(JsonArray items)
        {
            var focused = FocusManager.GetFocusedElement() as Button;
            var index = recentButtons.IndexOf(focused);
            var key = index >= 0 ? focused.Tag as string : null;
            var removing = index >= 0 && index % 2 == 1;
            var clearing = focused == ClearButton;
            RecentRows.Children.Clear();
            recentButtons.Clear();
            RecentEmpty.Visibility = items.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            ClearButton.IsEnabled = items.Count != 0;
            var ghostStyle = (Style)Application.Current.Resources["TypelleGhostButtonStyle"];
            foreach (var value in items)
            {
                var item = value.GetObject();
                var token = Read(item, "key");
                var name = Read(item, "name");
                var date = Read(item, "date");
                var removeLabel = Read(item, "removeLabel");
                var row = new Grid { Margin = new Thickness(0, 0, 0, 1), Background = new SolidColorBrush(Colors.Transparent) };
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

                var itemGrid = new Grid();
                itemGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                itemGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                var docIcon = new FontIcon
                {
                    Glyph = "\uE8A5",
                    FontSize = 12,
                    Foreground = muted,
                    Margin = new Thickness(0, 3, 8, 0),
                    VerticalAlignment = VerticalAlignment.Top
                };
                var text = new StackPanel();
                text.Children.Add(new TextBlock
                {
                    Text = name,
                    Foreground = ink,
                    FontSize = 12.5,
                    LineHeight = 17,
                    MaxLines = 2,
                    TextWrapping = TextWrapping.Wrap,
                    TextTrimming = TextTrimming.CharacterEllipsis
                });
                text.Children.Add(new TextBlock
                {
                    Text = date,
                    Foreground = muted,
                    Opacity = 0.85,
                    FontSize = 11,
                    Margin = new Thickness(0, 1, 0, 0)
                });
                itemGrid.Children.Add(docIcon);
                Grid.SetColumn(text, 1);
                itemGrid.Children.Add(text);

                var open = new Button
                {
                    Style = ghostStyle,
                    Content = itemGrid,
                    Tag = token,
                    HorizontalAlignment = HorizontalAlignment.Stretch,
                    HorizontalContentAlignment = HorizontalAlignment.Stretch,
                    Padding = touchDensity ? new Thickness(8, 9, 8, 9) : new Thickness(6, 4, 6, 4)
                };
                AutomationProperties.SetAutomationId(open, "NativeRecentOpen");
                AutomationProperties.SetName(open, name);
                ToolTipService.SetToolTip(open, name);
                open.Click += (sender, args) => InvokeAction("open", token);
                row.Children.Add(open);
                recentButtons.Add(open);

                var remove = new Button
                {
                    Style = ghostStyle,
                    Content = new FontIcon { Glyph = "\uE711", FontSize = touchDensity ? 11 : 10 },
                    Tag = token,
                    MinWidth = touchDensity ? 36 : 24,
                    MinHeight = touchDensity ? 36 : 24,
                    Margin = new Thickness(4, 0, 0, 0),
                    Padding = new Thickness(4),
                    VerticalAlignment = VerticalAlignment.Center,
                    Foreground = muted,
                    Opacity = 0.58
                };
                AutomationProperties.SetAutomationId(remove, "NativeRecentRemove");
                AutomationProperties.SetName(remove, removeLabel);
                ToolTipService.SetToolTip(remove, removeLabel);
                remove.Click += (sender, args) => InvokeAction("remove", token);
                Grid.SetColumn(remove, 1);
                row.Children.Add(remove);
                recentButtons.Add(remove);
                row.RightTapped += (sender, args) =>
                {
                    args.Handled = true;
                    ShowRecentRowContextMenu(row, args.GetPosition(row), token, name, removeLabel);
                };
                RecentRows.Children.Add(row);
            }
            if (index >= 0 && recentButtons.Count > 0)
            {
                var matching = recentButtons.Where((button, position) => (position % 2 == 1) == removing && (string)button.Tag == key).FirstOrDefault();
                (matching ?? recentButtons[Math.Min(index, recentButtons.Count - 1)]).Focus(FocusState.Programmatic);
            }
            else if (index >= 0 || clearing && items.Count == 0) SearchButton.Focus(FocusState.Programmatic);
        }

        private void ApplyMetadata(JsonArray fields)
        {
            MetadataRows.Children.Clear();
            MetadataEmpty.Visibility = fields.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            var consolas = new FontFamily("Consolas");
            for (var index = 0; index < fields.Count; index++)
            {
                var field = fields[index].GetObject();
                var row = new Grid();
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(2, GridUnitType.Star) });
                var fieldKey = Read(field, "key");
                var fieldValue = Read(field, "value");
                var key = new TextBlock
                {
                    Text = fieldKey,
                    FontFamily = consolas,
                    FontSize = 11.5,
                    Foreground = muted,
                    TextWrapping = TextWrapping.Wrap,
                    Margin = new Thickness(0, 1, 8, 0)
                };
                var text = new TextBlock
                {
                    Text = fieldValue,
                    FontSize = 12.5,
                    Foreground = ink,
                    TextWrapping = TextWrapping.Wrap,
                    IsTextSelectionEnabled = true
                };
                AutomationProperties.SetAutomationId(text, "NativeMetadataValue");
                row.Children.Add(key);
                Grid.SetColumn(text, 1);
                row.Children.Add(text);
                var wrapper = new Border
                {
                    Background = new SolidColorBrush(Colors.Transparent),
                    BorderThickness = new Thickness(0, index > 0 ? 1 : 0, 0, 0),
                    BorderBrush = lineSoftBrush,
                    Padding = new Thickness(2, 6, 2, 6),
                    Child = row
                };
                wrapper.RightTapped += (sender, args) =>
                {
                    args.Handled = true;
                    ShowMetadataRowContextMenu(wrapper, args.GetPosition(wrapper), fieldKey, fieldValue);
                };
                MetadataRows.Children.Add(wrapper);
            }
        }

        internal void RefreshPalette()
        {
            if (lastPalette != null) ApplyPalette(lastPalette, lastDark);
        }

        private void ApplyPalette(JsonObject palette, bool dark)
        {
            lastPalette = palette;
            lastDark = dark;
            RequestedTheme = dark ? ElementTheme.Dark : ElementTheme.Light;
            var background = ReadColor(palette, "panelAlt", dark ? Colors.Black : Colors.White);
            var surface = ReadColor(palette, "panel", background);
            var foreground = ReadColor(palette, "ink", dark ? Colors.White : Colors.Black);
            var subtle = ReadColor(palette, "muted", foreground);
            var separator = ReadColor(palette, "lineSoft", subtle);
            var border = ReadColor(palette, "line", separator);
            var highContrast = new AccessibilitySettings().HighContrast;
            if (highContrast)
            {
                var system = new UISettings();
                background = surface = system.UIElementColor(UIElementType.Window);
                foreground = subtle = separator = border = system.UIElementColor(UIElementType.WindowText);
            }
            menuDark = dark;
            menuHighContrast = highContrast;
            menuBg = surface;
            menuBorder = border;
            menuInk = foreground;
            menuSep = separator;
            var surfaceBrush = new SolidColorBrush(surface);
            var borderBrush = new SolidColorBrush(border);
            lineSoftBrush = new SolidColorBrush(separator);
            PaneBorder.Background = new SolidColorBrush(background);
            PaneBorder.BorderBrush = borderBrush;
            SearchHeaderBorder.BorderBrush = borderBrush;
            MetadataSeparator.BorderBrush = ReferencesSeparator.BorderBrush = lineSoftBrush;
            SearchButton.Background = CloseButton.Background = surfaceBrush;
            SearchButton.BorderBrush = CloseButton.BorderBrush = borderBrush;
            ink = new SolidColorBrush(foreground);
            muted = new SolidColorBrush(subtle);
            RecentHeading.Foreground = MetadataHeading.Foreground = muted;
            RecentEmpty.Foreground = MetadataEmpty.Foreground = muted;
            SearchButton.Foreground = CloseButton.Foreground = ReferencesButton.Foreground = ink;
            SearchButtonText.Foreground = muted;
            SearchIcon.Foreground = ClearButton.Foreground = ReferencesIcon.Foreground = muted;
            ReferencesChevron.Foreground = muted;
        }

        private static void CopyPlainText(string text)
        {
            var data = new DataPackage();
            data.SetText(text ?? string.Empty);
            Clipboard.SetContent(data);
            Clipboard.Flush();
        }

        private MenuFlyout CreateStyledFlyout()
        {
            return new MenuFlyout
            {
                MenuFlyoutPresenterStyle = NativeMenuStyling.BuildPresenterStyle(
                    menuDark ? ElementTheme.Dark : ElementTheme.Light,
                    menuBg,
                    menuBorder,
                    menuHighContrast)
            };
        }

        private void ShowRecentRowContextMenu(FrameworkElement anchor, Windows.Foundation.Point pos, string token, string fileName, string removeLabel)
        {
            if (string.IsNullOrEmpty(token)) return;
            var flyout = CreateStyledFlyout();
            var hideShortcut = true;
            if (!string.IsNullOrEmpty(openLabel))
            {
                flyout.Items.Add(NativeMenuStyling.CreateContextItem(
                    openLabel, "\uE8E5", string.Empty, true, touchDensity, hideShortcut, menuInk, menuSep, menuHighContrast,
                    (s, e) => InvokeAction("open", token)));
            }
            if (!string.IsNullOrEmpty(copyNameLabel) && !string.IsNullOrEmpty(fileName))
            {
                flyout.Items.Add(NativeMenuStyling.CreateContextItem(
                    copyNameLabel, "\uE8C8", string.Empty, true, touchDensity, hideShortcut, menuInk, menuSep, menuHighContrast,
                    (s, e) => CopyPlainText(fileName)));
            }
            if (flyout.Items.Count > 0)
            {
                var sep = new MenuFlyoutSeparator();
                NativeMenuStyling.ApplyItemChrome(sep, string.Empty, string.Empty, touchDensity, true, menuInk, menuSep, menuHighContrast);
                flyout.Items.Add(sep);
            }
            if (!string.IsNullOrEmpty(removeLabel))
            {
                flyout.Items.Add(NativeMenuStyling.CreateContextItem(
                    removeLabel, "\uE711", string.Empty, true, touchDensity, hideShortcut, menuInk, menuSep, menuHighContrast,
                    (s, e) => InvokeAction("remove", token)));
            }
            if (!string.IsNullOrEmpty(clearLabel))
            {
                flyout.Items.Add(NativeMenuStyling.CreateContextItem(
                    clearLabel, "\uE74D", string.Empty, recentItemsCache.Count > 0, touchDensity, hideShortcut, menuInk, menuSep, menuHighContrast,
                    (s, e) => InvokeAction("clear", string.Empty)));
            }
            if (flyout.Items.Count > 0) flyout.ShowAt(anchor, pos);
        }

        private void ShowMetadataRowContextMenu(FrameworkElement anchor, Windows.Foundation.Point pos, string fieldKey, string fieldValue)
        {
            if (string.IsNullOrEmpty(fieldKey) && string.IsNullOrEmpty(fieldValue)) return;
            var flyout = CreateStyledFlyout();
            if (!string.IsNullOrEmpty(copyValueLabel) && !string.IsNullOrEmpty(fieldValue))
            {
                flyout.Items.Add(NativeMenuStyling.CreateContextItem(
                    copyValueLabel, "\uE8C8", string.Empty, true, touchDensity, true, menuInk, menuSep, menuHighContrast,
                    (s, e) => CopyPlainText(fieldValue)));
            }
            if (!string.IsNullOrEmpty(copyFieldLabel) && !string.IsNullOrEmpty(fieldKey))
            {
                flyout.Items.Add(NativeMenuStyling.CreateContextItem(
                    copyFieldLabel, "\uE8C8", string.Empty, true, touchDensity, true, menuInk, menuSep, menuHighContrast,
                    (s, e) => CopyPlainText(fieldKey + ": " + fieldValue)));
            }
            if (flyout.Items.Count > 0) flyout.ShowAt(anchor, pos);
        }

        private static string Read(JsonObject model, string key)
        {
            return model.GetNamedString(key, string.Empty);
        }

        private static Color ReadColor(JsonObject model, string key, Color fallback)
        {
            var value = Read(model, key);
            uint rgb;
            if (value.Length != 7 || value[0] != '#' ||
                !uint.TryParse(value.Substring(1), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out rgb)) return fallback;
            return Color.FromArgb(255, (byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb);
        }

        private void InvokeAction(string id, string value)
        {
            var handler = ActionRequested;
            if (handler != null) handler(this, new InspectorSummaryActionEventArgs(id, value));
        }

        private void OnPaneKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (!e.Handled && e.Key == VirtualKey.Escape) e.Handled = RequestBack();
        }

        private void OnSearchClick(object sender, RoutedEventArgs e) { InvokeAction("search", string.Empty); }
        private void OnReferencesClick(object sender, RoutedEventArgs e) { InvokeAction("references", string.Empty); }
        private void OnClearClick(object sender, RoutedEventArgs e) { InvokeAction("clear", string.Empty); }
        private void OnCloseClick(object sender, RoutedEventArgs e) { InvokeAction("close", string.Empty); }
    }
}

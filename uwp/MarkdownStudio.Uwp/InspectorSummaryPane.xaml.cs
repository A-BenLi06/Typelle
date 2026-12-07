using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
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
        private string recentState;
        private string metadataState;
        private string colors;
        private bool narrow;

        public InspectorSummaryPane()
        {
            InitializeComponent();
        }

        public event EventHandler<InspectorSummaryActionEventArgs> ActionRequested;

        public void ApplyModel(JsonObject model)
        {
            if (model.GetNamedNumber("version", 0) != 1) return;
            narrow = model.GetNamedBoolean("narrow", false);
            CloseButton.Visibility = narrow ? Visibility.Visible : Visibility.Collapsed;
            CloseButton.Content = Read(model, "closeLabel");
            SearchButton.Content = Read(model, "searchLabel");
            ReferencesButton.Content = Read(model, "referencesLabel");
            RecentHeading.Text = Read(model, "recentLabel");
            RecentEmpty.Text = Read(model, "recentEmpty");
            MetadataHeading.Text = Read(model, "metadataLabel");
            MetadataEmpty.Text = Read(model, "metadataEmpty");
            var clear = Read(model, "clearLabel");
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
            foreach (var value in items)
            {
                var item = value.GetObject();
                var token = Read(item, "key");
                var name = Read(item, "name");
                var date = Read(item, "date");
                var removeLabel = Read(item, "removeLabel");
                var row = new Grid { Margin = new Thickness(0, 0, 0, 4) };
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                var text = new StackPanel();
                text.Children.Add(new TextBlock { Text = name, Foreground = ink, FontSize = 13, TextWrapping = TextWrapping.Wrap });
                text.Children.Add(new TextBlock { Text = date, Foreground = muted, FontSize = 11 });
                var open = new Button
                {
                    Content = text, Tag = token, HorizontalAlignment = HorizontalAlignment.Stretch,
                    HorizontalContentAlignment = HorizontalAlignment.Left, Padding = new Thickness(8, 4, 8, 4),
                    Background = new SolidColorBrush(Colors.Transparent), BorderThickness = new Thickness(0),
                };
                AutomationProperties.SetAutomationId(open, "NativeRecentOpen");
                AutomationProperties.SetName(open, name);
                ToolTipService.SetToolTip(open, name);
                open.Click += (sender, args) => InvokeAction("open", token);
                row.Children.Add(open);
                recentButtons.Add(open);

                var remove = new Button
                {
                    Content = new FontIcon { Glyph = "\uE711", FontSize = 12 }, Tag = token,
                    MinWidth = 32, Margin = new Thickness(4, 0, 0, 0), Padding = new Thickness(6),
                    VerticalAlignment = VerticalAlignment.Stretch,
                    Background = new SolidColorBrush(Colors.Transparent), BorderThickness = new Thickness(0), Foreground = muted,
                };
                AutomationProperties.SetAutomationId(remove, "NativeRecentRemove");
                AutomationProperties.SetName(remove, removeLabel);
                ToolTipService.SetToolTip(remove, removeLabel);
                remove.Click += (sender, args) => InvokeAction("remove", token);
                Grid.SetColumn(remove, 1);
                row.Children.Add(remove);
                recentButtons.Add(remove);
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
            foreach (var value in fields)
            {
                var field = value.GetObject();
                var row = new Grid { Margin = new Thickness(0, 0, 0, 6) };
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(2, GridUnitType.Star) });
                var key = new TextBlock { Text = Read(field, "key"), Foreground = muted, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 8, 0) };
                var text = new TextBlock { Text = Read(field, "value"), Foreground = ink, TextWrapping = TextWrapping.Wrap, IsTextSelectionEnabled = true };
                AutomationProperties.SetAutomationId(text, "NativeMetadataValue");
                row.Children.Add(key);
                Grid.SetColumn(text, 1);
                row.Children.Add(text);
                MetadataRows.Children.Add(row);
            }
        }

        private void ApplyPalette(JsonObject palette, bool dark)
        {
            RequestedTheme = dark ? ElementTheme.Dark : ElementTheme.Light;
            var background = ReadColor(palette, "panelAlt", dark ? Colors.Black : Colors.White);
            var foreground = ReadColor(palette, "ink", dark ? Colors.White : Colors.Black);
            var subtle = ReadColor(palette, "muted", foreground);
            var separator = ReadColor(palette, "lineSoft", subtle);
            if (new AccessibilitySettings().HighContrast)
            {
                var system = new UISettings();
                background = system.UIElementColor(UIElementType.Window);
                foreground = subtle = separator = system.UIElementColor(UIElementType.WindowText);
            }
            PaneBorder.Background = new SolidColorBrush(background);
            PaneBorder.BorderBrush = RecentSeparator.BorderBrush = MetadataSeparator.BorderBrush =
                ReferencesSeparator.BorderBrush = new SolidColorBrush(separator);
            SearchButton.BorderBrush = ReferencesButton.BorderBrush = PaneBorder.BorderBrush;
            ink = new SolidColorBrush(foreground);
            muted = new SolidColorBrush(subtle);
            RecentHeading.Foreground = MetadataHeading.Foreground = ink;
            RecentEmpty.Foreground = MetadataEmpty.Foreground = muted;
            SearchButton.Foreground = ReferencesButton.Foreground = ink;
            ClearButton.Foreground = muted;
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

using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Windows.Data.Json;
using Windows.System;
using Windows.UI;
using Windows.UI.Core;
using Windows.UI.ViewManagement;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Automation;
using Windows.UI.Xaml.Controls;
using Windows.UI.Xaml.Controls.Primitives;
using Windows.UI.Xaml.Input;
using Windows.UI.Xaml.Media;

namespace MarkdownStudio.Uwp
{
    public sealed class PreferenceChangeEventArgs : EventArgs
    {
        public string Id { get; private set; }
        public string Value { get; private set; }

        internal PreferenceChangeEventArgs(string id, string value)
        {
            Id = id;
            Value = value;
        }
    }

    public sealed partial class PreferencesPane : UserControl
    {
        private sealed class CategoryView
        {
            public string Id;
            public StackPanel Panel;
            public TextBlock Title;
            public ListBoxItem ListItem;
            public FontIcon NavIcon;
            public TextBlock NavLabel;
            public readonly List<RowView> Rows = new List<RowView>();
        }

        private sealed class RowView
        {
            public FrameworkElement Element;
            public bool Heading;
            public string Search;
            public Action<JsonObject> Update;
        }

        private sealed class ComboChoiceEntry
        {
            public string Tag;
            public string Label;
            public bool Enabled;
        }

        private readonly List<CategoryView> categories = new List<CategoryView>();
        private readonly List<Action> textCommits = new List<Action>();
        private readonly List<TextBlock> inkTexts = new List<TextBlock>();
        private readonly List<TextBlock> mutedTexts = new List<TextBlock>();
        private readonly List<Border> sectionDividers = new List<Border>();
        private readonly List<Control> themedSurfaceControls = new List<Control>();
        private readonly List<HyperlinkButton> linkButtons = new List<HyperlinkButton>();
        private readonly List<Border> valueBadges = new List<Border>();
        private readonly List<ToggleSwitch> toggleSwitches = new List<ToggleSwitch>();
        private readonly List<Slider> sliders = new List<Slider>();
        private readonly Dictionary<ComboBox, Action> pendingComboRefreshes = new Dictionary<ComboBox, Action>();
        private readonly HashSet<Popup> trackedComboPopups = new HashSet<Popup>();
        private readonly Dictionary<Popup, ComboBox> popupToCombo = new Dictionary<Popup, ComboBox>();
        private bool lastDark;
        private bool lastHighContrast;
        private Brush lastInkBrush;
        private Brush lastMutedBrush;
        private JsonObject lastPalette;
        private string toggleOnLabel = string.Empty;
        private string toggleOffLabel = string.Empty;
        private string activeCategory;
        private bool updating;
        private bool selectingCategory;
        private Control lastControl;
        private ComboBox openDropDown;
        private Control initialFocus;
        private bool touchDensity;

        public event EventHandler CloseRequested;
        public event EventHandler<PreferenceChangeEventArgs> PreferenceChanged;

        internal SplitView CategoryPane => SettingsSplitView;

        public PreferencesPane()
        {
            InitializeComponent();
        }

        public void Open(JsonObject model)
        {
            CheckVersion(model);
            updating = true;
            try
            {
                lastControl = null;
                openDropDown = null;
                if (activeCategory == null) activeCategory = Read(model, "activeCategory");
                SearchBox.Text = string.Empty;
                CategoriesList.Items.Clear();
                CategoryContent.Children.Clear();
                CategoryContent.Children.Add(NoResults);
                categories.Clear();
                textCommits.Clear();
                inkTexts.Clear();
                mutedTexts.Clear();
                sectionDividers.Clear();
                themedSurfaceControls.Clear();
                linkButtons.Clear();
                valueBadges.Clear();
                toggleSwitches.Clear();
                sliders.Clear();
                pendingComboRefreshes.Clear();
                foreach (var popup in trackedComboPopups) popup.Closed -= OnComboPopupClosed;
                trackedComboPopups.Clear();
                popupToCombo.Clear();
                foreach (var categoryValue in model.GetNamedArray("categories"))
                {
                    var category = categoryValue.GetObject();
                    var id = Read(category, "id");
                    var navIcon = new FontIcon
                    {
                        FontFamily = new FontFamily("Segoe MDL2 Assets"),
                        Glyph = CategoryGlyph(id),
                        FontSize = 15,
                        Margin = new Thickness(0, 0, 12, 0),
                        VerticalAlignment = VerticalAlignment.Center
                    };
                    var navLabel = new TextBlock
                    {
                        FontSize = 14,
                        VerticalAlignment = VerticalAlignment.Center
                    };
                    var navRow = new StackPanel { Orientation = Orientation.Horizontal };
                    navRow.Children.Add(navIcon);
                    navRow.Children.Add(navLabel);
                    var listItem = new ListBoxItem
                    {
                        Tag = id,
                        Padding = new Thickness(14, 10, 14, 10),
                        Content = navRow
                    };
                    var title = new TextBlock { Style = (Style)Resources["PreferencesCategoryTitleStyle"] };
                    inkTexts.Add(title);
                    var view = new CategoryView
                    {
                        Id = id,
                        Panel = new StackPanel { Margin = new Thickness(0, 0, 0, 20) },
                        Title = title,
                        ListItem = listItem,
                        NavIcon = navIcon,
                        NavLabel = navLabel
                    };
                    AutomationProperties.SetAutomationId(view.ListItem, "NativePreferenceCategory-" + id);
                    view.Panel.Children.Add(view.Title);
                    var headingCount = 0;
                    foreach (var rowValue in category.GetNamedArray("rows"))
                    {
                        var rowSpec = rowValue.GetObject();
                        var isHeading = Read(rowSpec, "kind") == "text" && rowSpec.GetNamedBoolean("heading", false);
                        var row = CreateRow(rowSpec, isHeading && headingCount == 0);
                        if (isHeading) headingCount++;
                        view.Rows.Add(row);
                        view.Panel.Children.Add(row.Element);
                    }
                    categories.Add(view);
                    CategoriesList.Items.Add(view.ListItem);
                    CategoryContent.Children.Add(view.Panel);
                }
                if (!categories.Any(category => category.Id == activeCategory))
                {
                    activeCategory = categories.Select(category => category.Id).FirstOrDefault();
                }
            }
            finally { updating = false; }
            ApplyModel(model);
            SetTouchDensity(touchDensity);
            UpdateResponsiveLayout(ActualWidth, true);
            ContentScroll.ChangeView(null, 0, null, true);
        }

        public void SetTouchDensity(bool touch)
        {
            touchDensity = touch;
            var height = touch ? 38 : 32;
            SearchBox.MinHeight = touch ? 40 : 34;
            foreach (var control in themedSurfaceControls)
            {
                if (control != null) control.MinHeight = height;
            }
            foreach (var slider in sliders)
            {
                if (slider != null) slider.MinHeight = touch ? 40 : 32;
            }
            foreach (var toggle in toggleSwitches)
            {
                if (toggle != null) toggle.Margin = touch ? new Thickness(0, 4, 0, 12) : new Thickness(0, 2, 0, 10);
            }
        }

        public void ApplyModel(JsonObject model)
        {
            CheckVersion(model);
            updating = true;
            try
            {
                var dark = model.GetNamedBoolean("dark", false);
                RequestedTheme = dark ? ElementTheme.Dark : ElementTheme.Light;
                Language = Read(model, "language");
                PreferencesTitle.Text = Read(model, "title");
                AutomationProperties.SetName(this, PreferencesTitle.Text);
                var closeLabel = Read(model, "closeLabel");
                AutomationProperties.SetName(CloseButton, closeLabel);
                ToolTipService.SetToolTip(CloseButton, closeLabel);
                AutomationProperties.SetName(CompactCloseButton, closeLabel);
                ToolTipService.SetToolTip(CompactCloseButton, closeLabel);
                var categoryLabel = Read(model, "categoryLabel");
                AutomationProperties.SetName(PaneToggleButton, categoryLabel);
                ToolTipService.SetToolTip(PaneToggleButton, categoryLabel);
                SearchBox.PlaceholderText = Read(model, "searchPlaceholder");
                AutomationProperties.SetName(SearchBox, Read(model, "searchLabel"));
                AutomationProperties.SetName(CategoriesList, categoryLabel);
                NoResults.Text = Read(model, "noResults");
                toggleOnLabel = Read(model, "toggleOnLabel");
                toggleOffLabel = Read(model, "toggleOffLabel");
                foreach (var toggle in toggleSwitches)
                {
                    toggle.OnContent = toggleOnLabel;
                    toggle.OffContent = toggleOffLabel;
                }

                foreach (var categoryValue in model.GetNamedArray("categories"))
                {
                    var category = categoryValue.GetObject();
                    var view = categories.First(item => item.Id == Read(category, "id"));
                    var label = Read(category, "label");
                    view.Title.Text = label;
                    view.NavLabel.Text = label;
                    AutomationProperties.SetName(view.ListItem, label);
                    var rows = category.GetNamedArray("rows");
                    for (var index = 0; index < rows.Count; index++)
                    {
                        var row = rows[index].GetObject();
                        view.Rows[index].Search = Read(row, "search");
                        view.Rows[index].Update(row);
                    }
                }
                ApplyPalette(dark, model.ContainsKey("palette") && model.GetNamedValue("palette").ValueType == JsonValueType.Object
                    ? model.GetNamedObject("palette") : new JsonObject());
                UpdateVisibility();
            }
            finally { updating = false; }
        }

        public void FocusInitialControl(bool focusSearch)
        {
            if (SettingsSplitView.DisplayMode == SplitViewDisplayMode.Overlay && !SettingsSplitView.IsPaneOpen)
            {
                initialFocus = CompactCloseButton;
            }
            else
            {
                initialFocus = focusSearch ? (Control)SearchBox : CloseButton;
            }
            initialFocus.Focus(FocusState.Programmatic);
        }

        public void FocusLastControl()
        {
            if (lastControl == null || !lastControl.Focus(FocusState.Programmatic)) initialFocus?.Focus(FocusState.Programmatic);
        }

        private static void CheckVersion(JsonObject model)
        {
            if (model.GetNamedNumber("version", 0) != 1) throw new InvalidOperationException("Unsupported native preferences contract.");
        }

        private static string Read(JsonObject value, string key)
        {
            return value.GetNamedString(key, string.Empty);
        }

        private static string CategoryGlyph(string id)
        {
            switch (id)
            {
                case "file": return "\uE7C3";
                case "editor": return "\uE70F";
                case "images": return "\uEB9F";
                case "markdown": return "\uE8A5";
                case "export": return "\uEDE1";
                case "appearance": return "\uE790";
                default: return "\uE713";
            }
        }

        private void ApplyPalette(bool dark, JsonObject palette)
        {
            lastDark = dark;
            lastPalette = palette;
            var bgColor = ParseColor(Read(palette, "bg"), dark ? Color.FromArgb(0xff, 0x36, 0x3b, 0x40) : Color.FromArgb(0xff, 0xff, 0xff, 0xff));
            var panelColor = ParseColor(Read(palette, "panel"), bgColor);
            var panelAltColor = ParseColor(Read(palette, "panelAlt"), dark ? Color.FromArgb(0xff, 0x2e, 0x33, 0x38) : Color.FromArgb(0xff, 0xfa, 0xfa, 0xfa));
            var inkColor = ParseColor(Read(palette, "ink"), dark ? Color.FromArgb(0xff, 0xc8, 0xcc, 0xd0) : Color.FromArgb(0xff, 0x33, 0x33, 0x33));
            var mutedColor = ParseColor(Read(palette, "muted"), dark ? Color.FromArgb(0xff, 0x8d, 0x94, 0x9a) : Color.FromArgb(0xff, 0x77, 0x77, 0x77));
            var lineColor = ParseColor(Read(palette, "line"), Color.FromArgb(0x44, inkColor.R, inkColor.G, inkColor.B));
            var lineSoftColor = ParseColor(Read(palette, "lineSoft"), dark ? Color.FromArgb(0xff, 0x43, 0x49, 0x4f) : Color.FromArgb(0xff, 0xee, 0xee, 0xee));
            var highContrast = new AccessibilitySettings().HighContrast;
            if (highContrast)
            {
                var settings = new UISettings();
                bgColor = panelColor = panelAltColor = settings.UIElementColor(UIElementType.Window);
                inkColor = mutedColor = lineColor = lineSoftColor = settings.UIElementColor(UIElementType.WindowText);
            }

            var bgBrush = new SolidColorBrush(bgColor);
            var panelBrush = new SolidColorBrush(panelColor);
            var panelAltBrush = new SolidColorBrush(panelAltColor);
            var inkBrush = new SolidColorBrush(inkColor);
            var mutedBrush = new SolidColorBrush(mutedColor);
            var lineBrush = new SolidColorBrush(lineColor);
            var lineSoftBrush = new SolidColorBrush(lineSoftColor);

            RootGrid.Background = bgBrush;
            SettingsSplitView.PaneBackground = panelAltBrush;
            CategoryRail.Background = panelAltBrush;
            CategoryRail.BorderBrush = lineBrush;
            CompactHeader.Background = panelAltBrush;
            CompactHeader.BorderBrush = lineBrush;
            ContentScroll.Background = bgBrush;
            PreferencesTitle.Foreground = inkBrush;
            CompactCategoryTitle.Foreground = inkBrush;
            NoResults.Foreground = mutedBrush;

            if (highContrast)
            {
                CloseButton.ClearValue(Control.ForegroundProperty);
                CompactCloseButton.ClearValue(Control.ForegroundProperty);
                PaneToggleButton.ClearValue(Control.ForegroundProperty);
                SearchBox.ClearValue(Control.ForegroundProperty);
            }
            else
            {
                CloseButton.Foreground = inkBrush;
                CompactCloseButton.Foreground = inkBrush;
                PaneToggleButton.Foreground = inkBrush;
                SearchBox.Foreground = inkBrush;
            }
            foreach (var control in themedSurfaceControls)
                ApplyControlPalette(control, highContrast, panelBrush, lineBrush, inkBrush);
            foreach (var link in linkButtons)
            {
                link.ClearValue(Control.ForegroundProperty);
            }
            foreach (var toggle in toggleSwitches)
            {
                if (highContrast) toggle.ClearValue(Control.ForegroundProperty);
                else toggle.Foreground = mutedBrush;
            }
            foreach (var badge in valueBadges)
            {
                if (highContrast)
                {
                    badge.ClearValue(Border.BackgroundProperty);
                    badge.ClearValue(Border.BorderBrushProperty);
                }
                else
                {
                    badge.Background = panelAltBrush;
                    badge.BorderBrush = lineSoftBrush;
                }
            }

            lastInkBrush = inkBrush;
            lastMutedBrush = mutedBrush;
            lastHighContrast = highContrast;

            foreach (var category in categories)
            {
                category.ListItem.Foreground = inkBrush;
            }
            UpdateCategorySelectionVisuals();
            foreach (var text in inkTexts) text.Foreground = inkBrush;
            foreach (var text in mutedTexts) text.Foreground = mutedBrush;
            foreach (var divider in sectionDividers) divider.Background = lineSoftBrush;
        }

        private void UpdateCategorySelectionVisuals()
        {
            var searching = SearchBox.Text.Trim().Length != 0;
            var accentBrush = Application.Current != null && Application.Current.Resources.ContainsKey("TypelleAccentBrush")
                ? Application.Current.Resources["TypelleAccentBrush"] as SolidColorBrush
                : null;
            if (accentBrush == null)
            {
                var fallback = lastDark ? Color.FromArgb(0xff, 0x4e, 0x9a, 0xcf) : Color.FromArgb(0xff, 0x41, 0x83, 0xc4);
                accentBrush = new SolidColorBrush(lastPalette != null ? ParseColor(Read(lastPalette, "accent"), fallback) : fallback);
            }
            foreach (var category in categories)
            {
                var isSelected = !searching && category.Id == activeCategory;
                if (lastHighContrast)
                {
                    category.NavIcon.ClearValue(Control.ForegroundProperty);
                    category.NavLabel.ClearValue(TextBlock.ForegroundProperty);
                }
                else
                {
                    category.NavIcon.Foreground = isSelected ? (Brush)accentBrush : lastMutedBrush;
                    category.NavLabel.Foreground = lastInkBrush;
                }
                category.NavLabel.FontWeight = isSelected ? Windows.UI.Text.FontWeights.SemiBold : Windows.UI.Text.FontWeights.Normal;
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

        private static Color ParseColor(string hex, Color fallback)
        {
            if (string.IsNullOrWhiteSpace(hex) || hex[0] != '#' || (hex.Length != 7 && hex.Length != 9)) return fallback;
            try
            {
                var offset = hex.Length == 9 ? 2 : 0;
                var a = offset == 2 ? Convert.ToByte(hex.Substring(1, 2), 16) : (byte)0xff;
                var r = Convert.ToByte(hex.Substring(1 + offset, 2), 16);
                var g = Convert.ToByte(hex.Substring(3 + offset, 2), 16);
                var b = Convert.ToByte(hex.Substring(5 + offset, 2), 16);
                return Color.FromArgb(a, r, g, b);
            }
            catch { return fallback; }
        }

        private RowView CreateRow(JsonObject spec, bool firstHeading)
        {
            if (Read(spec, "kind") == "text")
            {
                var heading = spec.GetNamedBoolean("heading", false);
                var text = new TextBlock
                {
                    Style = (Style)Resources[heading ? "PreferencesSectionStyle" : "PreferencesCaptionStyle"]
                };
                if (heading)
                {
                    inkTexts.Add(text);
                    if (firstHeading) text.Margin = new Thickness(0, 2, 0, 10);
                    return new RowView { Element = text, Heading = true, Update = row => text.Text = Read(row, "label") };
                }
                mutedTexts.Add(text);
                text.Margin = new Thickness(0, 2, 0, 10);
                return new RowView { Element = text, Heading = false, Update = row => text.Text = Read(row, "label") };
            }

            var panel = new StackPanel { Margin = new Thickness(0, 0, 0, 10) };
            var controls = spec.GetNamedArray("controls");
            if (controls.Count > 0 && controls.All(value => Read(value.GetObject(), "kind") == "choice"))
            {
                var choice = CreateChoices(panel, Read(controls[0].GetObject(), "id"));
                return new RowView { Element = panel, Update = choice };
            }

            var title = new TextBlock { TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 4) };
            inkTexts.Add(title);
            panel.Children.Add(title);
            var refresh = controls.Select(value => CreateWidget(panel, value.GetObject())).ToList();
            return new RowView
            {
                Element = panel,
                Update = row =>
                {
                    var items = row.GetNamedArray("controls");
                    title.Text = Read(row, "label");
                    title.Visibility = items.Count > 1 && title.Text.Length > 0 &&
                        !items.Any(value => Read(value.GetObject(), "label") == title.Text)
                        ? Visibility.Visible : Visibility.Collapsed;
                    for (var index = 0; index < refresh.Count; index++) refresh[index](items[index].GetObject());
                }
            };
        }

        private static bool IsLinkAction(string id)
        {
            return id == "customShortcutsBtn" || id == "zoomResetBtn" || id == "wpmResetBtn";
        }

        private Action<JsonObject> CreateChoices(Panel parent, string firstId)
        {
            var label = new TextBlock { TextWrapping = TextWrapping.Wrap };
            inkTexts.Add(label);
            var combo = new ComboBox
            {
                Style = FindAppStyle("TypelleComboBoxStyle"),
                Margin = new Thickness(0, 4, 0, 0),
                MinWidth = 240,
                MaxWidth = 380
            };
            themedSurfaceControls.Add(combo);
            TrackDropDown(combo);
            AutomationProperties.SetAutomationId(combo, "NativePreferenceChoices-" + firstId);
            parent.Children.Add(label);
            parent.Children.Add(combo);
            combo.SelectionChanged += (sender, args) =>
            {
                var item = combo.SelectedItem as ComboBoxItem;
                if (item != null && item.IsEnabled) ReportChange(combo, (string)item.Tag, string.Empty);
            };
            return row =>
            {
                label.Text = Read(row, "label");
                AutomationProperties.SetName(combo, label.Text);
                var choices = row.GetNamedArray("controls");
                var entries = new List<ComboChoiceEntry>(choices.Count);
                var activeIndex = -1;
                for (var index = 0; index < choices.Count; index++)
                {
                    var choice = choices[index].GetObject();
                    entries.Add(new ComboChoiceEntry
                    {
                        Tag = Read(choice, "id"),
                        Label = Read(choice, "label"),
                        Enabled = choice.GetNamedBoolean("enabled", true)
                    });
                    if (Read(choice, "value") == "true") activeIndex = index;
                }
                UpdateComboChoices(combo, entries, activeIndex, true);
            };
        }

        private Action<JsonObject> CreateWidget(Panel parent, JsonObject spec)
        {
            var id = Read(spec, "id");
            var kind = Read(spec, "kind");
            Control widget;
            Action<JsonObject> update;
            TextBlock rangeValueText = null;
            if (kind == "toggle")
            {
                var text = new TextBlock { TextWrapping = TextWrapping.Wrap, FontSize = 13.5 };
                inkTexts.Add(text);
                var toggle = new ToggleSwitch
                {
                    Style = FindAppStyle("TypelleToggleSwitchStyle"),
                    Header = text,
                    OnContent = toggleOnLabel,
                    OffContent = toggleOffLabel,
                    MinWidth = 0,
                    Margin = touchDensity ? new Thickness(0, 4, 0, 4) : new Thickness(0, 1, 0, 1)
                };
                toggleSwitches.Add(toggle);
                var syncingToggle = false;
                toggle.Toggled += (sender, args) =>
                {
                    if (updating || syncingToggle || !toggle.IsEnabled) return;
                    ReportChange(toggle, id, toggle.IsOn ? "true" : "false");
                };
                widget = toggle;
                update = control =>
                {
                    text.Text = Read(control, "label");
                    var next = Read(control, "value") == "true";
                    if (toggle.IsOn != next)
                    {
                        syncingToggle = true;
                        try { toggle.IsOn = next; }
                        finally { syncingToggle = false; }
                    }
                };
            }
            else if (kind == "action")
            {
                if (IsLinkAction(id))
                {
                    var text = new TextBlock { TextWrapping = TextWrapping.Wrap };
                    var link = new HyperlinkButton
                    {
                        Style = FindAppStyle("TypelleHyperlinkButtonStyle"),
                        Content = text,
                        Padding = new Thickness(0, 4, 0, 4),
                        Margin = new Thickness(0, 2, 0, 2)
                    };
                    linkButtons.Add(link);
                    link.Click += (sender, args) => ReportChange(link, id, string.Empty);
                    widget = link;
                    update = control => text.Text = Read(control, "label");
                }
                else
                {
                    var button = new Button
                    {
                        Style = FindAppStyle("TypelleSecondaryButtonStyle"),
                        MinHeight = 32,
                        Padding = new Thickness(14, 6, 14, 6),
                        Margin = new Thickness(0, 4, 0, 0)
                    };
                    themedSurfaceControls.Add(button);
                    var text = new TextBlock { TextWrapping = TextWrapping.Wrap };
                    button.Content = text;
                    button.Click += (sender, args) => ReportChange(button, id, string.Empty);
                    widget = button;
                    update = control => text.Text = Read(control, "label");
                }
            }
            else
            {
                var label = new TextBlock { TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 4) };
                inkTexts.Add(label);
                if (kind == "range")
                {
                    label.Margin = new Thickness(0, 0, 12, 0);
                    rangeValueText = new TextBlock
                    {
                        FontFamily = new FontFamily("Consolas"),
                        FontSize = 12,
                        VerticalAlignment = VerticalAlignment.Center
                    };
                    inkTexts.Add(rangeValueText);
                    var rangeValueBadge = new Border
                    {
                        CornerRadius = new CornerRadius(0),
                        BorderThickness = new Thickness(1),
                        Padding = new Thickness(7, 2, 7, 2),
                        VerticalAlignment = VerticalAlignment.Center,
                        Child = rangeValueText
                    };
                    valueBadges.Add(rangeValueBadge);
                    var headerRow = new Grid { MaxWidth = 360, HorizontalAlignment = HorizontalAlignment.Stretch, Margin = new Thickness(0, 0, 0, 4) };
                    headerRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                    headerRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                    Grid.SetColumn(label, 0);
                    Grid.SetColumn(rangeValueBadge, 1);
                    headerRow.Children.Add(label);
                    headerRow.Children.Add(rangeValueBadge);
                    parent.Children.Add(headerRow);
                }
                else
                {
                    parent.Children.Add(label);
                }
                if (kind == "select")
                {
                    var combo = new ComboBox
                    {
                        Style = FindAppStyle("TypelleComboBoxStyle"),
                        MinWidth = 240,
                        MaxWidth = 360
                    };
                    themedSurfaceControls.Add(combo);
                    TrackDropDown(combo);
                    combo.SelectionChanged += (sender, args) =>
                    {
                        var item = combo.SelectedItem as ComboBoxItem;
                        if (item != null) ReportChange(combo, id, (string)item.Tag);
                    };
                    widget = combo;
                    update = control =>
                    {
                        var selected = Read(control, "value");
                        var activeIndex = -1;
                        var options = control.GetNamedArray("options");
                        var entries = new List<ComboChoiceEntry>(options.Count);
                        for (var index = 0; index < options.Count; index++)
                        {
                            var option = options[index].GetObject();
                            var optionValue = Read(option, "value");
                            entries.Add(new ComboChoiceEntry
                            {
                                Tag = optionValue,
                                Label = Read(option, "label"),
                                Enabled = true
                            });
                            if (optionValue == selected) activeIndex = index;
                        }
                        UpdateComboChoices(combo, entries, activeIndex, false);
                    };
                }
                else if (kind == "range")
                {
                    var pendingValues = new Queue<double>();
                    var slider = new Slider
                    {
                        Style = FindAppStyle("TypelleSliderStyle"),
                        Maximum = spec.GetNamedNumber("maximum"),
                        Minimum = spec.GetNamedNumber("minimum"),
                        StepFrequency = spec.GetNamedNumber("step"),
                        SnapsTo = SliderSnapsTo.StepValues,
                        MinWidth = 170, MaxWidth = 360, HorizontalAlignment = HorizontalAlignment.Stretch
                    };
                    sliders.Add(slider);
                    slider.ValueChanged += (sender, args) =>
                    {
                        if (updating || !slider.IsEnabled) return;
                        pendingValues.Enqueue(args.NewValue);
                        ReportChange(slider, id, args.NewValue.ToString(CultureInfo.InvariantCulture));
                    };
                    widget = slider;
                    update = control =>
                    {
                        double value;
                        if (!double.TryParse(Read(control, "value"), NumberStyles.Float, CultureInfo.InvariantCulture, out value)) return;
                        // Acknowledgments arrive in order while the thumb can move ahead of them.
                        if (pendingValues.Count > 0 && pendingValues.Peek() == value) pendingValues.Dequeue();
                        if (pendingValues.Count == 0) slider.Value = value;
                    };
                }
                else if (kind == "text" || kind == "number")
                {
                    var box = new TextBox
                    {
                        Style = FindAppStyle("TypelleTextBoxStyle"),
                        IsSpellCheckEnabled = false,
                        MaxWidth = 420,
                        MinWidth = 170,
                        HorizontalAlignment = HorizontalAlignment.Left
                    };
                    themedSurfaceControls.Add(box);
                    if (kind == "number")
                    {
                        var scope = new InputScope();
                        scope.Names.Add(new InputScopeName { NameValue = InputScopeNameValue.Number });
                        box.InputScope = scope;
                    }
                    var committed = string.Empty;
                    Action commit = () =>
                    {
                        if (updating || box.Text == committed) return;
                        committed = box.Text;
                        ReportChange(box, id, committed);
                    };
                    textCommits.Add(commit);
                    box.LostFocus += (sender, args) => commit();
                    box.KeyDown += (sender, args) =>
                    {
                        if (args.Key != VirtualKey.Enter) return;
                        commit();
                        args.Handled = true;
                    };
                    widget = box;
                    update = control =>
                    {
                        box.PlaceholderText = Read(control, "placeholder");
                        if (box.FocusState != FocusState.Unfocused && box.Text != committed) return;
                        committed = Read(control, "value");
                        if (box.Text != committed) box.Text = committed;
                    };
                }
                else throw new InvalidOperationException("Unsupported native preference control.");

                var updateValue = update;
                update = control =>
                {
                    label.Text = Read(control, "label");
                    updateValue(control);
                };
            }

            parent.Children.Add(widget);
            AutomationProperties.SetAutomationId(widget, "NativePreference-" + id);
            var caption = new TextBlock { Style = (Style)Resources["PreferencesCaptionStyle"] };
            mutedTexts.Add(caption);
            parent.Children.Add(caption);
            return control =>
            {
                widget.IsEnabled = control.GetNamedBoolean("enabled", true);
                AutomationProperties.SetName(widget, Read(control, "label"));
                update(control);
                if (rangeValueText != null)
                {
                    rangeValueText.Text = Read(control, "output");
                    caption.Visibility = Visibility.Collapsed;
                }
                else
                {
                    caption.Text = Read(control, "suffix");
                    caption.Visibility = caption.Text.Length > 0 ? Visibility.Visible : Visibility.Collapsed;
                }
            };
        }

        private static bool NeedsComboRebuild(ComboBox combo, List<ComboChoiceEntry> entries)
        {
            if (combo.Items.Count != entries.Count) return true;
            for (var index = 0; index < entries.Count; index++)
            {
                var item = combo.Items[index] as ComboBoxItem;
                var entry = entries[index];
                if (item == null || (string)item.Tag != entry.Tag || (string)item.Content != entry.Label) return true;
            }
            return false;
        }

        private void UpdateComboChoices(ComboBox combo, List<ComboChoiceEntry> entries, int activeIndex, bool isChoiceGroup)
        {
            Action apply = () =>
            {
                if (NeedsComboRebuild(combo, entries))
                {
                    combo.SelectedIndex = -1;
                    // Older WinRT ComboBox controls cache the collapsed item's content.
                    // A changed projection needs new items before restoring selection.
                    combo.Items.Clear();
                    foreach (var entry in entries)
                    {
                        var item = new ComboBoxItem
                        {
                            Tag = entry.Tag,
                            Content = entry.Label,
                            IsEnabled = entry.Enabled
                        };
                        if (isChoiceGroup) AutomationProperties.SetAutomationId(item, "NativePreference-" + entry.Tag);
                        combo.Items.Add(item);
                    }
                }
                else if (isChoiceGroup)
                {
                    for (var index = 0; index < entries.Count; index++)
                    {
                        var item = combo.Items[index] as ComboBoxItem;
                        if (item == null) continue;
                        AutomationProperties.SetAutomationId(item, "NativePreference-" + entries[index].Tag);
                        item.IsEnabled = entries[index].Enabled;
                    }
                }
                UpdateSelection(combo, activeIndex);
                if (isChoiceGroup) combo.IsEnabled = entries.Any(entry => entry.Enabled);
            };

            if (NeedsComboRebuild(combo, entries) && IsComboPopupOpen(combo))
            {
                // Clearing ComboBox.Items while its Popup/CarouselPanel is still open or animating
                // re-enters ItemContainerGenerator::StartAt during layout and raises E_UNEXPECTED.
                pendingComboRefreshes[combo] = apply;
                return;
            }

            pendingComboRefreshes.Remove(combo);
            apply();
        }

        private static Popup FindTemplatePopup(DependencyObject root)
        {
            if (root == null) return null;
            var count = VisualTreeHelper.GetChildrenCount(root);
            for (var index = 0; index < count; index++)
            {
                var child = VisualTreeHelper.GetChild(root, index);
                var popup = child as Popup;
                if (popup != null) return popup;
                var nested = FindTemplatePopup(child);
                if (nested != null) return nested;
            }
            return null;
        }

        private bool IsComboPopupOpen(ComboBox combo)
        {
            if (combo == null) return false;
            var popup = FindTemplatePopup(combo);
            if (popup != null && trackedComboPopups.Add(popup))
            {
                popupToCombo[popup] = combo;
                popup.Closed += OnComboPopupClosed;
            }
            return combo.IsDropDownOpen || (popup != null && popup.IsOpen);
        }

        private void OnComboPopupClosed(object sender, object e)
        {
            var popup = sender as Popup;
            ComboBox combo;
            if (popup != null && popupToCombo.TryGetValue(popup, out combo))
            {
                ScheduleFlushPendingComboRefresh(combo);
            }
        }

        private void ScheduleFlushPendingComboRefresh(ComboBox combo)
        {
            if (combo == null || !pendingComboRefreshes.ContainsKey(combo)) return;
            var ignored = Dispatcher.RunAsync(CoreDispatcherPriority.Normal, () =>
            {
                if (IsComboPopupOpen(combo)) return;
                Action apply;
                if (!pendingComboRefreshes.TryGetValue(combo, out apply)) return;
                pendingComboRefreshes.Remove(combo);
                var wasUpdating = updating;
                updating = true;
                try { apply(); }
                finally { updating = wasUpdating; }
            });
        }

        private static void UpdateSelection(ComboBox combo, int activeIndex)
        {
            if (combo.SelectedIndex != activeIndex) combo.SelectedIndex = activeIndex;
        }

        private void ReportChange(Control source, string id, string value)
        {
            if (updating || !source.IsEnabled) return;
            lastControl = source;
            PreferenceChanged?.Invoke(this, new PreferenceChangeEventArgs(id, value));
        }

        private void UpdateVisibility()
        {
            var query = SearchBox.Text.Trim();
            var searching = query.Length != 0;
            var matchFound = false;
            foreach (var category in categories)
            {
                var categoryMatch = searching && ContainsQuery(category.Title.Text, query);
                var categoryVisible = categoryMatch;
                RowView heading = null;
                foreach (var row in category.Rows)
                {
                    var visible = !searching || categoryMatch || ContainsQuery(row.Search, query);
                    row.Element.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
                    categoryVisible |= visible;
                    if (row.Heading) heading = row;
                    else if (visible && heading != null) heading.Element.Visibility = Visibility.Visible;
                }
                var showCategory = searching ? categoryVisible : category.Id == activeCategory;
                category.Panel.Visibility = showCategory ? Visibility.Visible : Visibility.Collapsed;
                matchFound |= showCategory;
            }
            NoResults.Visibility = searching && !matchFound ? Visibility.Visible : Visibility.Collapsed;
            var currentCategory = categories.FirstOrDefault(category => category.Id == activeCategory);
            CompactCategoryTitle.Text = searching
                ? PreferencesTitle.Text
                : (currentCategory != null ? currentCategory.Title.Text : PreferencesTitle.Text);
            var selected = searching ? -1 : categories.FindIndex(category => category.Id == activeCategory);
            selectingCategory = true;
            try
            {
                CategoriesList.SelectedIndex = selected;
            }
            finally { selectingCategory = false; }
            UpdateCategorySelectionVisuals();
        }

        private static bool ContainsQuery(string value, string query)
        {
            return value.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private void OnSearchChanged(AutoSuggestBox sender, AutoSuggestBoxTextChangedEventArgs e)
        {
            if (updating) return;
            UpdateVisibility();
            ContentScroll.ChangeView(null, 0, null, true);
        }

        private void OnCategoryChanged(object sender, SelectionChangedEventArgs e)
        {
            if (updating || selectingCategory) return;
            var item = ((Selector)sender).SelectedItem as FrameworkElement;
            if (item == null) return;
            activeCategory = (string)item.Tag;
            if (SearchBox.Text.Length == 0) UpdateVisibility();
            else SearchBox.Text = string.Empty;
            if (SettingsSplitView.DisplayMode == SplitViewDisplayMode.Overlay)
            {
                SettingsSplitView.IsPaneOpen = false;
            }
            ContentScroll.ChangeView(null, 0, null, true);
        }

        private void OnTogglePaneClick(object sender, RoutedEventArgs e)
        {
            SettingsSplitView.IsPaneOpen = !SettingsSplitView.IsPaneOpen;
        }

        private void OnSizeChanged(object sender, SizeChangedEventArgs e)
        {
            UpdateResponsiveLayout(e.NewSize.Width);
        }

        private void UpdateResponsiveLayout(double width, bool opening = false)
        {
            var compact = width > 0 && width < 720;
            var mode = compact ? SplitViewDisplayMode.Overlay : SplitViewDisplayMode.Inline;
            // Resizing within overlay mode (including a keyboard inset) preserves the user's drawer.
            if (opening || SettingsSplitView.DisplayMode != mode)
            {
                SettingsSplitView.DisplayMode = mode;
                SettingsSplitView.IsPaneOpen = !compact;
            }
            CompactHeader.Visibility = compact ? Visibility.Visible : Visibility.Collapsed;
            CategoryContent.Margin = compact ? new Thickness(16, 16, 16, 28) : new Thickness(36, 24, 40, 40);
            CategoryContent.HorizontalAlignment = compact ? HorizontalAlignment.Stretch : HorizontalAlignment.Left;
        }

        private void OnKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Key != VirtualKey.Escape || e.Handled) return;
            e.Handled = true;
            RequestClose();
        }

        private void OnCloseClick(object sender, RoutedEventArgs e)
        {
            RequestClose();
        }

        private void TrackDropDown(ComboBox combo)
        {
            combo.DropDownOpened += (sender, args) =>
            {
                openDropDown = combo;
                IsComboPopupOpen(combo);
            };
            combo.DropDownClosed += (sender, args) =>
            {
                if (openDropDown == combo) openDropDown = null;
                ScheduleFlushPendingComboRefresh(combo);
            };
        }

        internal bool TryDismissDropDown()
        {
            if (openDropDown == null || !openDropDown.IsDropDownOpen) return false;
            openDropDown.IsDropDownOpen = false;
            return true;
        }

        internal void RefreshPalette()
        {
            if (lastPalette != null) ApplyPalette(lastDark, lastPalette);
        }

        internal void RequestClose()
        {
            foreach (var commit in textCommits) commit();
            CloseRequested?.Invoke(this, EventArgs.Empty);
        }
    }
}

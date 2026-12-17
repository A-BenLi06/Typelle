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
using Windows.UI.Xaml.Automation.Peers;
using Windows.UI.Xaml.Controls;
using Windows.UI.Xaml.Input;
using Windows.UI.Xaml.Media;

namespace MarkdownStudio.Uwp
{
    public sealed class ProductInfoActionEventArgs : EventArgs
    {
        public string Id { get; private set; }
        public string Value { get; private set; }

        internal ProductInfoActionEventArgs(string id, string value)
        {
            Id = id;
            Value = value;
        }
    }

    public sealed partial class ProductInfoPane : UserControl
    {
        private readonly SolidColorBrush ink = new SolidColorBrush();
        private readonly SolidColorBrush muted = new SolidColorBrush();
        private readonly SolidColorBrush line = new SolidColorBrush();
        private readonly SolidColorBrush lineSoft = new SolidColorBrush();
        private readonly SolidColorBrush surface = new SolidColorBrush();
        private readonly SolidColorBrush surfaceAlt = new SolidColorBrush();
        private readonly Dictionary<string, Button> aboutButtons = new Dictionary<string, Button>(StringComparer.Ordinal);
        private readonly List<Button> actionButtonList = new List<Button>();
        private readonly Dictionary<string, string> bodies = new Dictionary<string, string>(StringComparer.Ordinal);
        private JsonObject about = new JsonObject();
        private JsonObject licenses = new JsonObject();
        private JsonObject guide = new JsonObject();
        private JsonArray components = new JsonArray();
        private JsonArray documents = new JsonArray();
        private string currentPage;
        private string returnAction;
        private double aboutOffset;
        private double lastActionLayoutWidth;
        private bool? lastFactsTwoCol;
        private bool highContrast;
        private string componentSource;
        private bool selecting;
        private bool resetScrollOnFocus;
        private bool touchDensity;
        private bool lastDark;
        private JsonObject lastPalette;

        public event EventHandler CloseRequested;
        public event EventHandler<ProductInfoActionEventArgs> ActionRequested;

        public ProductInfoPane()
        {
            InitializeComponent();
            PaneTitle.Foreground = ProductName.Foreground = ComponentTitle.Foreground = LicenseText.Foreground = ink;
            ProductSubtitle.Foreground = AboutStatus.Foreground = AboutAffiliation.Foreground = muted;
            LicenseIntro.Foreground = ComponentMeta.Foreground = muted;
            HeaderBorder.BorderBrush = LicenseTextBorder.BorderBrush = EngineCard.BorderBrush = line;
            HeroDivider.Background = lineSoft;
            EngineName.Foreground = ink;
            EngineDescription.Foreground = muted;
        }

        public void Open(JsonObject model)
        {
            currentPage = Read(model, "page");
            returnAction = null;
            aboutOffset = 0;
            bodies.Clear();
            UpdateStatus(string.Empty);
            ApplyModel(model);
            DiagnosticsButton.IsChecked = about.GetNamedBoolean("diagnosticsExpanded", false);
            UpdateDiagnosticsVisibility();
            if (currentPage == "licenses") SelectInitialComponent();
            resetScrollOnFocus = true;
            SetTouchDensity(touchDensity);
            UpdateResponsiveLayout(ActualWidth);
        }

        public void SetTouchDensity(bool touch)
        {
            touchDensity = touch;
            DiagnosticsButton.MinHeight = touch ? 40 : 34;
            foreach (var button in actionButtonList)
            {
                if (button != null) button.MinHeight = touch ? 40 : 34;
            }
        }

        private void UpdateResponsiveLayout(double width)
        {
            var narrow = width > 0 && width < 540;
            HeaderBorder.Padding = narrow ? new Thickness(4, 4, 12, 4) : new Thickness(8, 4, 20, 4);
            ContentScroll.Margin = narrow ? new Thickness(12, 0, 12, 0) : new Thickness(16, 0, 16, 0);
            LicenseTextBorder.Padding = narrow ? new Thickness(10, 10, 10, 10) : new Thickness(16, 14, 16, 14);
        }

        public void ApplyModel(JsonObject model)
        {
            if (model.GetNamedNumber("version", 0) != 1)
                throw new InvalidOperationException("Unsupported native product info contract.");

            var dark = model.GetNamedBoolean("dark", false);
            RequestedTheme = dark ? ElementTheme.Dark : ElementTheme.Light;
            var language = Read(model, "language");
            if (!string.IsNullOrEmpty(language)) Language = language;
            var closeLabel = Read(model, "closeLabel");
            AutomationProperties.SetName(CloseButton, closeLabel);
            ToolTipService.SetToolTip(CloseButton, closeLabel);
            ApplyPalette(dark, model.GetNamedObject("palette", new JsonObject()));

            about = model.GetNamedObject("about", new JsonObject());
            licenses = model.GetNamedObject("licenses", new JsonObject());
            guide = model.GetNamedObject("guide", new JsonObject());
            var aboutBody = JsonObject.Parse(about.Stringify());
            aboutBody.Remove("status");
            aboutBody.Remove("diagnosticsExpanded");
            if (BodyChanged("about", aboutBody)) BuildAbout();
            if (BodyChanged("licenses", licenses)) BuildLicenses();
            if (BodyChanged("guide", guide)) BuildSections(GuideContent, guide.GetNamedArray("sections", new JsonArray()));
            if (about.ContainsKey("status")) UpdateStatus(Read(about, "status"));
            if (string.IsNullOrEmpty(currentPage)) currentPage = Read(model, "page");
            ApplyPage();
        }

        public void UpdateStatus(string text)
        {
            text = text ?? string.Empty;
            if (AboutStatus.Text == text) return;
            AboutStatus.Text = text;
            AboutStatus.Visibility = Visible(text.Length > 0);
            var peer = FrameworkElementAutomationPeer.FromElement(AboutStatus);
            if (peer != null) peer.RaiseAutomationEvent(AutomationEvents.LiveRegionChanged);
        }

        public void FocusInitialControl()
        {
            CloseButton.Focus(FocusState.Programmatic);
            if (resetScrollOnFocus)
            {
                resetScrollOnFocus = false;
                ScrollTo(0);
            }
        }

        public void RequestBack()
        {
            if (currentPage == "licenses")
            {
                if (DocumentSelector.IsDropDownOpen)
                {
                    DocumentSelector.IsDropDownOpen = false;
                    return;
                }
                if (ComponentSelector.IsDropDownOpen)
                {
                    ComponentSelector.IsDropDownOpen = false;
                    return;
                }
            }

            if (returnAction == null)
            {
                CloseRequested?.Invoke(this, EventArgs.Empty);
                return;
            }

            var action = returnAction;
            returnAction = null;
            currentPage = "about";
            ApplyPage();
            Button button;
            if (!aboutButtons.TryGetValue(action, out button) || !button.Focus(FocusState.Programmatic)) FocusInitialControl();
            ScrollTo(aboutOffset);
        }

        private void BuildAbout()
        {
            ProductName.Text = Read(about, "product");
            ProductSubtitle.Text = Read(about, "subtitle");
            AboutAffiliation.Text = Read(about, "affiliation");
            var diagnosticsLabel = Read(about, "diagnosticsLabel");
            DiagnosticsButton.Content = CreateActionContent("diagnostics", diagnosticsLabel);
            AutomationProperties.SetName(DiagnosticsButton, diagnosticsLabel);
            ApplyButtonChrome(DiagnosticsButton);

            BuildFacts(AboutFacts, about.GetNamedArray("facts", new JsonArray()));
            var engine = about.GetNamedObject("engine", new JsonObject());
            EngineName.Text = Read(engine, "name");
            EngineDescription.Text = Read(engine, "description");
            EngineCard.Visibility = Visible(EngineName.Text.Length > 0);
            BuildFacts(AboutDiagnostics, about.GetNamedArray("diagnostics", new JsonArray()));
            BuildSections(AboutSections, about.GetNamedArray("sections", new JsonArray()));

            ClearActionRows();
            actionButtonList.Clear();
            aboutButtons.Clear();
            var buttonStyle = FindAppStyle("TypelleSecondaryButtonStyle");
            foreach (var value in about.GetNamedArray("actions", new JsonArray()))
            {
                var action = value.GetObject();
                var id = Read(action, "id");
                var actionValue = Read(action, "value");
                var label = Read(action, "label");
                var button = new Button
                {
                    Style = buttonStyle,
                    Content = CreateActionContent(id, label),
                    MinHeight = touchDensity ? 40 : 34,
                    Padding = new Thickness(12, 6, 12, 6),
                    HorizontalAlignment = HorizontalAlignment.Left,
                };
                ApplyButtonChrome(button);
                AutomationProperties.SetName(button, label);
                AutomationProperties.SetAutomationId(button, "NativeProductInfoAction-" + id);
                button.Click += (sender, args) => InvokeAboutAction(id, actionValue);
                aboutButtons[id] = button;
                actionButtonList.Add(button);
            }
            RebuildActionRows();
        }

        private void InvokeAboutAction(string id, string value)
        {
            if (id == "licenses" || id == "guide")
            {
                aboutOffset = ContentScroll.VerticalOffset;
                returnAction = id;
                currentPage = id;
                if (id == "licenses") SelectInitialComponent();
                ApplyPage();
                FocusInitialControl();
                ScrollTo(0);
                return;
            }

            ActionRequested?.Invoke(this, new ProductInfoActionEventArgs(id, value));
        }

        private void BuildLicenses()
        {
            var oldComponent = SelectedComponentId();
            var oldDocument = DocumentSelector.SelectedIndex;
            LicenseIntro.Text = Read(licenses, "intro");
            SourceLink.Content = Read(licenses, "sourceLabel");
            ComponentSelector.Header = Read(licenses, "componentLabel");
            DocumentSelector.Header = Read(licenses, "documentLabel");
            AutomationProperties.SetName(ComponentSelector, (string)ComponentSelector.Header);
            AutomationProperties.SetName(DocumentSelector, (string)DocumentSelector.Header);
            AutomationProperties.SetName(LicenseTextBorder, Read(licenses, "textLabel"));
            components = licenses.GetNamedArray("components", new JsonArray());

            selecting = true;
            try
            {
                var initialIndex = InitialComponentIndex();
                var oldIndex = FindComponent(oldComponent);
                ComponentSelector.Items.Clear();
                foreach (var value in components)
                {
                    var component = value.GetObject();
                    var label = Read(component, "label");
                    ComponentSelector.Items.Add(label.Length > 0 ? label : Read(component, "name"));
                }
                ComponentSelector.SelectedIndex = oldIndex >= 0 ? oldIndex : initialIndex;
                ApplyComponent(oldIndex >= 0 ? oldDocument : 0);
            }
            finally { selecting = false; }
            ComponentSelector.Visibility = Visible(components.Count > 0);
        }

        private void SelectInitialComponent()
        {
            selecting = true;
            try
            {
                ComponentSelector.SelectedIndex = InitialComponentIndex();
                ApplyComponent(0);
            }
            finally { selecting = false; }
        }

        private int InitialComponentIndex()
        {
            var initial = FindComponent(Read(licenses, "selectedComponent"));
            return initial >= 0 || components.Count == 0 ? initial : 0;
        }

        private int FindComponent(string id)
        {
            if (string.IsNullOrEmpty(id)) return -1;
            for (var index = 0; index < components.Count; index++)
            {
                if (Read(components[index].GetObject(), "id") == id) return index;
            }
            return -1;
        }

        private string SelectedComponentId()
        {
            var index = ComponentSelector.SelectedIndex;
            return index >= 0 && index < components.Count ? Read(components[index].GetObject(), "id") : string.Empty;
        }

        private void ApplyComponent(int documentIndex)
        {
            var index = ComponentSelector.SelectedIndex;
            var component = index >= 0 && index < components.Count ? components[index].GetObject() : new JsonObject();
            ComponentTitle.Text = Read(component, "name");
            ComponentTitle.Visibility = Visible(ComponentTitle.Text.Length > 0);
            ComponentMeta.Text = Read(component, "meta");
            ComponentMeta.Visibility = Visible(ComponentMeta.Text.Length > 0);
            componentSource = Read(component, "source");
            SourceLink.Visibility = Visible(componentSource.Length > 0);
            documents = component.GetNamedArray("documents", new JsonArray());
            var overview = component.GetNamedArray("overview", new JsonArray());
            BuildSections(LicenseOverview, overview);
            LicenseOverview.Visibility = Visible(overview.Count > 0 || documents.Count == 0);
            if (overview.Count == 0 && documents.Count == 0)
                AddText(LicenseOverview, Read(licenses, "unavailableLabel"), 0, false, false);
            DocumentSelector.Items.Clear();
            foreach (var value in documents) DocumentSelector.Items.Add(Read(value.GetObject(), "title"));
            DocumentSelector.SelectedIndex = documents.Count > 0 && documentIndex >= 0 && documentIndex < documents.Count
                ? documentIndex
                : documents.Count > 0 ? 0 : -1;
            DocumentSelector.Visibility = LicenseTextBorder.Visibility = Visible(documents.Count > 0);
            ApplyDocument();
        }

        private void ApplyDocument()
        {
            var index = DocumentSelector.SelectedIndex;
            LicenseText.Text = index >= 0 && index < documents.Count ? Read(documents[index].GetObject(), "text") : string.Empty;
        }

        private void ApplyPage()
        {
            AboutContent.Visibility = Visible(currentPage == "about");
            LicenseContent.Visibility = Visible(currentPage == "licenses");
            GuideContent.Visibility = Visible(currentPage == "guide");
            var page = currentPage == "licenses" ? licenses : currentPage == "guide" ? guide : about;
            PaneTitle.Text = Read(page, "title");
            AutomationProperties.SetName(this, PaneTitle.Text);
        }

        private void BuildFacts(StackPanel target, JsonArray facts)
        {
            target.Children.Clear();
            var twoCol = AvailableContentWidth() >= 520;
            lastFactsTwoCol = twoCol;
            if (!twoCol)
            {
                foreach (var item in facts)
                {
                    var fact = item.GetObject();
                    target.Children.Add(WrapFactBorder(CreateFactCell(fact)));
                }
                return;
            }

            for (var index = 0; index < facts.Count; index += 2)
            {
                if (index + 1 >= facts.Count)
                {
                    target.Children.Add(WrapFactBorder(CreateFactCell(facts[index].GetObject())));
                    continue;
                }

                var row = new Grid();
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(24) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

                var left = CreateFactCell(facts[index].GetObject());
                var right = CreateFactCell(facts[index + 1].GetObject());
                Grid.SetColumn(right, 2);
                row.Children.Add(left);
                row.Children.Add(right);
                target.Children.Add(WrapFactBorder(row));
            }
        }

        private StackPanel CreateFactCell(JsonObject fact)
        {
            var cell = new StackPanel();
            cell.Children.Add(new TextBlock
            {
                Text = Read(fact, "label"),
                TextWrapping = TextWrapping.Wrap,
                Foreground = muted,
                FontSize = 11,
                FontWeight = FontWeights.SemiBold,
                CharacterSpacing = 45,
                Margin = new Thickness(0, 0, 0, 2),
            });
            cell.Children.Add(new TextBlock
            {
                Text = Read(fact, "value"),
                TextWrapping = TextWrapping.Wrap,
                Foreground = ink,
                FontSize = 13.5,
            });
            return cell;
        }

        private Border WrapFactBorder(UIElement content)
        {
            return new Border
            {
                BorderThickness = new Thickness(0, 0, 0, 1),
                BorderBrush = lineSoft,
                Padding = new Thickness(0, 8, 0, 8),
                Child = content,
            };
        }

        private void BuildSections(StackPanel target, JsonArray sections)
        {
            target.Children.Clear();
            var index = 0;
            foreach (var item in sections)
            {
                var section = item.GetObject();
                if (index > 0)
                {
                    target.Children.Add(new Border
                    {
                        Height = 1,
                        Background = lineSoft,
                        Margin = new Thickness(0, 14, 0, 4),
                    });
                }
                AddText(target, Read(section, "title"), index == 0 ? 8 : 10, true, false);
                foreach (var paragraph in section.GetNamedArray("paragraphs", new JsonArray()))
                    AddText(target, paragraph.GetString(), 0, false, false);
                foreach (var value in section.GetNamedArray("links", new JsonArray()))
                {
                    var link = value.GetObject();
                    var url = Read(link, "url");
                    var button = new HyperlinkButton
                    {
                        Style = FindAppStyle("TypelleHyperlinkButtonStyle"),
                        Content = Read(link, "title"),
                        Padding = new Thickness(0, 6, 0, 6)
                    };
                    button.Click += (sender, args) => OpenSource(url);
                    target.Children.Add(button);
                }
                index++;
            }
        }

        private void AddText(StackPanel target, string text, double top, bool heading, bool isMuted)
        {
            if (string.IsNullOrEmpty(text)) return;
            target.Children.Add(new TextBlock
            {
                Text = text,
                TextWrapping = TextWrapping.Wrap,
                Foreground = isMuted ? muted : ink,
                FontSize = heading && !isMuted ? 15 : 13.5,
                LineHeight = heading ? 0 : 22,
                FontWeight = heading ? FontWeights.SemiBold : FontWeights.Normal,
                Margin = new Thickness(0, top, 0, heading ? 6 : 8),
            });
        }

        private StackPanel CreateActionContent(string id, string label)
        {
            var stack = new StackPanel { Orientation = Orientation.Horizontal };
            stack.Children.Add(new FontIcon
            {
                FontFamily = new FontFamily("Segoe MDL2 Assets"),
                Glyph = ActionGlyph(id),
                FontSize = 13,
                Margin = new Thickness(0, 0, 8, 0),
                VerticalAlignment = VerticalAlignment.Center,
            });
            stack.Children.Add(new TextBlock
            {
                Text = label,
                TextWrapping = TextWrapping.Wrap,
                FontSize = 13,
                VerticalAlignment = VerticalAlignment.Center,
            });
            return stack;
        }

        private static string ActionGlyph(string id)
        {
            switch (id)
            {
                case "guide": return "\uE82D";
                case "licenses": return "\uE8F1";
                case "copy": return "\uE8C8";
                case "support": return "\uE74E";
                case "contact": return "\uE715";
                case "diagnostics": return "\uE9D9";
                default: return "\uE946";
            }
        }

        private void ClearActionRows()
        {
            foreach (var child in AboutActionRows.Children)
            {
                var row = child as StackPanel;
                if (row != null) row.Children.Clear();
            }
            AboutActionRows.Children.Clear();
        }

        private void RebuildActionRows()
        {
            ClearActionRows();
            if (actionButtonList.Count == 0) return;

            var maxWidth = AvailableContentWidth();
            lastActionLayoutWidth = maxWidth;
            const double gap = 8;
            StackPanel row = null;
            double rowWidth = 0;
            foreach (var button in actionButtonList)
            {
                button.MaxWidth = maxWidth;
                button.Measure(new Windows.Foundation.Size(maxWidth, double.PositiveInfinity));
                var width = Math.Ceiling(button.DesiredSize.Width);
                if (row != null && row.Children.Count > 0 && rowWidth + gap + width > maxWidth)
                {
                    row = null;
                    rowWidth = 0;
                }
                if (row == null)
                {
                    row = new StackPanel
                    {
                        Orientation = Orientation.Horizontal,
                        Margin = new Thickness(0, 0, 0, 8),
                    };
                    AboutActionRows.Children.Add(row);
                }
                button.Margin = new Thickness(0, 0, gap, 0);
                row.Children.Add(button);
                rowWidth += (row.Children.Count > 1 ? gap : 0) + width;
            }
        }

        private double AvailableContentWidth()
        {
            var viewport = ContentScroll.ViewportWidth;
            if (viewport > 40) return viewport;
            if (ActualWidth > 40) return Math.Min(760, Math.Max(280, ActualWidth - 32));
            return 720;
        }

        private void OnPaneSizeChanged(object sender, SizeChangedEventArgs e)
        {
            UpdateResponsiveLayout(e.NewSize.Width);
            if (currentPage != "about") return;
            var width = AvailableContentWidth();
            var twoCol = width >= 520;
            if (lastFactsTwoCol != twoCol)
            {
                BuildFacts(AboutFacts, about.GetNamedArray("facts", new JsonArray()));
                BuildFacts(AboutDiagnostics, about.GetNamedArray("diagnostics", new JsonArray()));
            }
            if (Math.Abs(width - lastActionLayoutWidth) >= 24)
            {
                RebuildActionRows();
            }
        }

        private bool BodyChanged(string page, JsonObject model)
        {
            var body = model.Stringify();
            string previous;
            if (bodies.TryGetValue(page, out previous) && body == previous) return false;
            bodies[page] = body;
            return true;
        }

        private void ScrollTo(double offset)
        {
            ContentScroll.UpdateLayout();
            ContentScroll.ChangeView(null, offset, null, true);
        }

        private void OpenSource(string url)
        {
            if (!string.IsNullOrEmpty(url)) ActionRequested?.Invoke(this, new ProductInfoActionEventArgs("openSource", url));
        }

        private void OnCloseClick(object sender, RoutedEventArgs e)
        {
            RequestBack();
        }

        private void OnPaneKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Key != VirtualKey.Escape) return;
            e.Handled = true;
            RequestBack();
        }

        private void OnDiagnosticsClick(object sender, RoutedEventArgs e)
        {
            UpdateDiagnosticsVisibility();
            var expanded = DiagnosticsButton.IsChecked == true ? "true" : "false";
            ActionRequested?.Invoke(this, new ProductInfoActionEventArgs("toggleDiagnostics", expanded));
        }

        private void UpdateDiagnosticsVisibility()
        {
            AboutDiagnostics.Visibility = Visible(DiagnosticsButton.IsChecked == true);
        }

        private void OnComponentChanged(object sender, SelectionChangedEventArgs e)
        {
            if (selecting) return;
            selecting = true;
            try { ApplyComponent(0); }
            finally { selecting = false; }
        }

        private void OnDocumentChanged(object sender, SelectionChangedEventArgs e)
        {
            if (!selecting) ApplyDocument();
        }

        private void OnSourceClick(object sender, RoutedEventArgs e)
        {
            OpenSource(componentSource);
        }

        internal void RefreshPalette()
        {
            if (lastPalette != null) ApplyPalette(lastDark, lastPalette);
        }

        private void ApplyPalette(bool dark, JsonObject palette)
        {
            lastDark = dark;
            lastPalette = palette;
            var background = ReadColor(palette, "bg", dark ? Colors.Black : Colors.White);
            var panel = ReadColor(palette, "panel", background);
            var panelAlt = ReadColor(palette, "panelAlt", panel);
            var text = ReadColor(palette, "ink", dark ? Colors.White : Colors.Black);
            var subdued = ReadColor(palette, "muted", text);
            var border = ReadColor(palette, "line", Color.FromArgb(0x44, text.R, text.G, text.B));
            var softBorder = ReadColor(palette, "lineSoft", Color.FromArgb(0x22, text.R, text.G, text.B));
            highContrast = new AccessibilitySettings().HighContrast;
            if (highContrast)
            {
                var settings = new UISettings();
                background = panel = panelAlt = settings.UIElementColor(UIElementType.Window);
                text = subdued = border = softBorder = settings.UIElementColor(UIElementType.WindowText);
            }
            RootGrid.Background = new SolidColorBrush(background);
            HeaderBorder.Background = new SolidColorBrush(panelAlt);
            EngineCard.Background = LicenseTextBorder.Background = new SolidColorBrush(panelAlt);
            ink.Color = text;
            muted.Color = subdued;
            line.Color = border;
            lineSoft.Color = softBorder;
            surface.Color = panel;
            surfaceAlt.Color = panelAlt;
            if (highContrast) CloseButton.ClearValue(Control.ForegroundProperty);
            else CloseButton.Foreground = new SolidColorBrush(text);
            ApplyButtonChrome(DiagnosticsButton);
            ApplyButtonChrome(ComponentSelector);
            ApplyButtonChrome(DocumentSelector);
            foreach (var button in actionButtonList) ApplyButtonChrome(button);
        }

        private void ApplyButtonChrome(Control button)
        {
            if (button == null) return;
            if (highContrast)
            {
                button.ClearValue(Control.BackgroundProperty);
                button.ClearValue(Control.BorderBrushProperty);
                button.ClearValue(Control.ForegroundProperty);
            }
            else
            {
                button.Background = surface;
                button.BorderBrush = line;
                button.Foreground = ink;
            }
        }

        private static Style FindAppStyle(string key)
        {
            object style;
            return Application.Current != null && Application.Current.Resources.TryGetValue(key, out style)
                ? style as Style
                : null;
        }

        private static Color ReadColor(JsonObject palette, string name, Color fallback)
        {
            var text = Read(palette, name);
            uint rgb;
            if (text.Length != 7 || text[0] != '#' ||
                !uint.TryParse(text.Substring(1), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out rgb)) return fallback;
            return Color.FromArgb(0xff, (byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb);
        }

        private static Visibility Visible(bool show)
        {
            return show ? Visibility.Visible : Visibility.Collapsed;
        }

        private static string Read(JsonObject value, string name)
        {
            return value.GetNamedString(name, string.Empty);
        }
    }
}

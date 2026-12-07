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
        private readonly Dictionary<string, Button> aboutButtons = new Dictionary<string, Button>(StringComparer.Ordinal);
        private readonly Dictionary<string, string> bodies = new Dictionary<string, string>(StringComparer.Ordinal);
        private JsonObject about = new JsonObject();
        private JsonObject licenses = new JsonObject();
        private JsonObject guide = new JsonObject();
        private JsonArray components = new JsonArray();
        private JsonArray documents = new JsonArray();
        private string currentPage;
        private string returnAction;
        private double aboutOffset;
        private string componentSource;
        private bool selecting;
        private bool resetScrollOnFocus;

        public event EventHandler CloseRequested;
        public event EventHandler<ProductInfoActionEventArgs> ActionRequested;

        public ProductInfoPane()
        {
            InitializeComponent();
            PaneTitle.Foreground = ProductName.Foreground = ComponentTitle.Foreground = LicenseText.Foreground = ink;
            ProductSubtitle.Foreground = AboutStatus.Foreground = AboutAffiliation.Foreground = muted;
            LicenseIntro.Foreground = ComponentMeta.Foreground = muted;
            HeaderBorder.BorderBrush = LicenseTextBorder.BorderBrush = EngineCard.BorderBrush = line;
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
        }

        public void ApplyModel(JsonObject model)
        {
            if (model.GetNamedNumber("version", 0) != 1)
                throw new InvalidOperationException("Unsupported native product info contract.");

            var dark = model.GetNamedBoolean("dark", false);
            RequestedTheme = dark ? ElementTheme.Dark : ElementTheme.Light;
            var language = Read(model, "language");
            if (!string.IsNullOrEmpty(language)) Language = language;
            CloseButton.Content = Read(model, "closeLabel");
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
            DiagnosticsButton.Content = Read(about, "diagnosticsLabel");
            BuildFacts(AboutFacts, about.GetNamedArray("facts", new JsonArray()));
            var engine = about.GetNamedObject("engine", new JsonObject());
            EngineName.Text = Read(engine, "name");
            EngineDescription.Text = Read(engine, "description");
            EngineCard.Visibility = Visible(EngineName.Text.Length > 0);
            BuildFacts(AboutDiagnostics, about.GetNamedArray("diagnostics", new JsonArray()));
            BuildSections(AboutSections, about.GetNamedArray("sections", new JsonArray()));

            AboutActions.Children.Clear();
            aboutButtons.Clear();
            foreach (var value in about.GetNamedArray("actions", new JsonArray()))
            {
                var action = value.GetObject();
                var id = Read(action, "id");
                var label = Read(action, "label");
                var button = new Button
                {
                    Content = new TextBlock { Text = label, TextWrapping = TextWrapping.Wrap },
                    MinHeight = 40,
                    Margin = new Thickness(0, 0, 0, 6),
                    HorizontalAlignment = HorizontalAlignment.Left,
                };
                AutomationProperties.SetName(button, label);
                AutomationProperties.SetAutomationId(button, "NativeProductInfoAction-" + id);
                button.Click += (sender, args) => InvokeAboutAction(id, Read(action, "value"));
                aboutButtons[id] = button;
                AboutActions.Children.Add(button);
            }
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
            foreach (var item in facts)
            {
                var fact = item.GetObject();
                AddText(target, Read(fact, "label"), 0, true, true);
                AddText(target, Read(fact, "value"), 0, false, false);
            }
        }

        private void BuildSections(StackPanel target, JsonArray sections)
        {
            target.Children.Clear();
            foreach (var item in sections)
            {
                var section = item.GetObject();
                AddText(target, Read(section, "title"), 12, true, false);
                foreach (var paragraph in section.GetNamedArray("paragraphs", new JsonArray()))
                    AddText(target, paragraph.GetString(), 0, false, false);
                foreach (var value in section.GetNamedArray("links", new JsonArray()))
                {
                    var link = value.GetObject();
                    var url = Read(link, "url");
                    var button = new HyperlinkButton { Content = Read(link, "title"), Padding = new Thickness(0, 8, 0, 8) };
                    button.Click += (sender, args) => OpenSource(url);
                    target.Children.Add(button);
                }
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
                FontSize = heading && !isMuted ? 18 : 14,
                FontWeight = heading ? FontWeights.SemiBold : FontWeights.Normal,
                Margin = new Thickness(0, top, 0, heading ? 4 : 8),
            });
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

        private void ApplyPalette(bool dark, JsonObject palette)
        {
            var background = ReadColor(palette, "bg", dark ? Colors.Black : Colors.White);
            var panel = ReadColor(palette, "panel", background);
            var panelAlt = ReadColor(palette, "panelAlt", panel);
            var text = ReadColor(palette, "ink", dark ? Colors.White : Colors.Black);
            var subdued = ReadColor(palette, "muted", text);
            var border = ReadColor(palette, "lineSoft", Color.FromArgb(0x44, text.R, text.G, text.B));
            if (new AccessibilitySettings().HighContrast)
            {
                var settings = new UISettings();
                background = panel = panelAlt = settings.UIElementColor(UIElementType.Window);
                text = subdued = border = settings.UIElementColor(UIElementType.WindowText);
            }
            RootGrid.Background = new SolidColorBrush(background);
            HeaderBorder.Background = LicenseTextBorder.Background = new SolidColorBrush(panel);
            EngineCard.Background = new SolidColorBrush(panelAlt);
            ink.Color = text;
            muted.Color = subdued;
            line.Color = border;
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

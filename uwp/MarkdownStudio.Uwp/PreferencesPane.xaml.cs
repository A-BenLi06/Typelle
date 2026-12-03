using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Windows.Data.Json;
using Windows.System;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Automation;
using Windows.UI.Xaml.Controls;
using Windows.UI.Xaml.Controls.Primitives;
using Windows.UI.Xaml.Input;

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
            public ComboBoxItem CompactItem;
            public readonly List<RowView> Rows = new List<RowView>();
        }

        private sealed class RowView
        {
            public FrameworkElement Element;
            public bool Heading;
            public string Search;
            public Action<JsonObject> Update;
        }

        private readonly List<CategoryView> categories = new List<CategoryView>();
        private readonly List<Action> textCommits = new List<Action>();
        private string activeCategory;
        private bool updating;
        private bool selectingCategory;
        private Control lastControl;

        public event EventHandler CloseRequested;
        public event EventHandler<PreferenceChangeEventArgs> PreferenceChanged;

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
                if (activeCategory == null) activeCategory = Read(model, "activeCategory");
                SearchBox.Text = string.Empty;
                CategoriesList.Items.Clear();
                CompactCategories.Items.Clear();
                CategoryContent.Children.Clear();
                CategoryContent.Children.Add(NoResults);
                categories.Clear();
                textCommits.Clear();
                foreach (var categoryValue in model.GetNamedArray("categories"))
                {
                    var category = categoryValue.GetObject();
                    var id = Read(category, "id");
                    var view = new CategoryView
                    {
                        Id = id,
                        Panel = new StackPanel { Margin = new Thickness(0, 0, 0, 20) },
                        Title = new TextBlock { Style = (Style)Resources["PreferencesCategoryTitleStyle"] },
                        ListItem = new ListBoxItem { Tag = id },
                        CompactItem = new ComboBoxItem { Tag = id }
                    };
                    AutomationProperties.SetAutomationId(view.ListItem, "NativePreferenceCategory-" + id);
                    AutomationProperties.SetAutomationId(view.CompactItem, "NativePreferenceCompactCategory-" + id);
                    view.Panel.Children.Add(view.Title);
                    foreach (var rowValue in category.GetNamedArray("rows"))
                    {
                        var row = CreateRow(rowValue.GetObject());
                        view.Rows.Add(row);
                        view.Panel.Children.Add(row.Element);
                    }
                    categories.Add(view);
                    CategoriesList.Items.Add(view.ListItem);
                    CompactCategories.Items.Add(view.CompactItem);
                    CategoryContent.Children.Add(view.Panel);
                }
                if (!categories.Any(category => category.Id == activeCategory))
                {
                    activeCategory = categories.Select(category => category.Id).FirstOrDefault();
                }
            }
            finally { updating = false; }
            ApplyModel(model);
            ContentScroll.ChangeView(null, 0, null, true);
        }

        public void ApplyModel(JsonObject model)
        {
            CheckVersion(model);
            updating = true;
            try
            {
                RequestedTheme = model.GetNamedBoolean("dark", false) ? ElementTheme.Dark : ElementTheme.Light;
                Language = Read(model, "language");
                PreferencesTitle.Text = Read(model, "title");
                AutomationProperties.SetName(this, PreferencesTitle.Text);
                CloseButton.Content = Read(model, "closeLabel");
                SearchBox.PlaceholderText = Read(model, "searchPlaceholder");
                AutomationProperties.SetName(SearchBox, Read(model, "searchLabel"));
                AutomationProperties.SetName(CategoriesList, Read(model, "categoryLabel"));
                AutomationProperties.SetName(CompactCategories, Read(model, "categoryLabel"));
                NoResults.Text = Read(model, "noResults");

                foreach (var categoryValue in model.GetNamedArray("categories"))
                {
                    var category = categoryValue.GetObject();
                    var view = categories.First(item => item.Id == Read(category, "id"));
                    view.Title.Text = Read(category, "label");
                    view.ListItem.Content = view.Title.Text;
                    view.CompactItem.Content = view.Title.Text;
                    var rows = category.GetNamedArray("rows");
                    for (var index = 0; index < rows.Count; index++)
                    {
                        var row = rows[index].GetObject();
                        view.Rows[index].Search = Read(row, "search");
                        view.Rows[index].Update(row);
                    }
                }
                UpdateVisibility();
            }
            finally { updating = false; }
        }

        public void FocusSearch()
        {
            SearchBox.Focus(FocusState.Programmatic);
        }

        public void FocusLastControl()
        {
            if (lastControl == null || !lastControl.Focus(FocusState.Programmatic)) FocusSearch();
        }

        private static void CheckVersion(JsonObject model)
        {
            if (model.GetNamedNumber("version", 0) != 1) throw new InvalidOperationException("Unsupported native preferences contract.");
        }

        private static string Read(JsonObject value, string key)
        {
            return value.GetNamedString(key, string.Empty);
        }

        private RowView CreateRow(JsonObject spec)
        {
            if (Read(spec, "kind") == "text")
            {
                var heading = spec.GetNamedBoolean("heading", false);
                var text = new TextBlock
                {
                    Style = (Style)Resources[heading ? "PreferencesSectionStyle" : "PreferencesCaptionStyle"]
                };
                if (!heading) text.Margin = new Thickness(0, 4, 0, 10);
                return new RowView { Element = text, Heading = heading, Update = row => text.Text = Read(row, "label") };
            }

            var panel = new StackPanel { Margin = new Thickness(0, 0, 0, 10) };
            var controls = spec.GetNamedArray("controls");
            if (controls.Count > 0 && controls.All(value => Read(value.GetObject(), "kind") == "choice"))
            {
                var choice = CreateChoices(panel, Read(controls[0].GetObject(), "id"));
                return new RowView { Element = panel, Update = choice };
            }

            var title = new TextBlock { TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 4) };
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

        private Action<JsonObject> CreateChoices(Panel parent, string firstId)
        {
            var label = new TextBlock { TextWrapping = TextWrapping.Wrap };
            var combo = new ComboBox { Margin = new Thickness(0, 4, 0, 0), MinWidth = 170, MaxWidth = 480 };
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
                var activeIndex = -1;
                for (var index = 0; index < choices.Count; index++)
                {
                    var choice = choices[index].GetObject();
                    var item = UpdateOption(combo, index, Read(choice, "id"), Read(choice, "label"));
                    AutomationProperties.SetAutomationId(item, "NativePreference-" + item.Tag);
                    item.IsEnabled = choice.GetNamedBoolean("enabled", true);
                    if (Read(choice, "value") == "true") activeIndex = index;
                }
                UpdateSelection(combo, choices.Count, activeIndex);
                combo.IsEnabled = combo.Items.OfType<ComboBoxItem>().Any(item => item.IsEnabled);
            };
        }

        private Action<JsonObject> CreateWidget(Panel parent, JsonObject spec)
        {
            var id = Read(spec, "id");
            var kind = Read(spec, "kind");
            Control widget;
            Action<JsonObject> update;
            if (kind == "toggle")
            {
                var text = new TextBlock { TextWrapping = TextWrapping.Wrap };
                var check = new CheckBox { Content = text };
                check.Checked += (sender, args) => ReportChange(check, id, "true");
                check.Unchecked += (sender, args) => ReportChange(check, id, "false");
                widget = check;
                update = control =>
                {
                    text.Text = Read(control, "label");
                    check.IsChecked = Read(control, "value") == "true";
                };
            }
            else if (kind == "action")
            {
                var button = new Button { Margin = new Thickness(0, 4, 0, 0) };
                var text = new TextBlock { TextWrapping = TextWrapping.Wrap };
                button.Content = text;
                button.Click += (sender, args) => ReportChange(button, id, string.Empty);
                widget = button;
                update = control => text.Text = Read(control, "label");
            }
            else
            {
                var label = new TextBlock { TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 4) };
                parent.Children.Add(label);
                if (kind == "select")
                {
                    var combo = new ComboBox { MinWidth = 170, MaxWidth = 480 };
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
                        for (var index = 0; index < options.Count; index++)
                        {
                            var option = options[index].GetObject();
                            var value = Read(option, "value");
                            UpdateOption(combo, index, value, Read(option, "label"));
                            if (value == selected) activeIndex = index;
                        }
                        UpdateSelection(combo, options.Count, activeIndex);
                    };
                }
                else if (kind == "range")
                {
                    var pendingValues = new Queue<double>();
                    var slider = new Slider
                    {
                        Maximum = spec.GetNamedNumber("maximum"),
                        Minimum = spec.GetNamedNumber("minimum"),
                        StepFrequency = spec.GetNamedNumber("step"),
                        SnapsTo = SliderSnapsTo.StepValues,
                        MinWidth = 170, MaxWidth = 420, HorizontalAlignment = HorizontalAlignment.Left
                    };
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
                        IsSpellCheckEnabled = false, MaxWidth = 420, MinWidth = 170,
                        HorizontalAlignment = HorizontalAlignment.Left
                    };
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
            parent.Children.Add(caption);
            return control =>
            {
                widget.IsEnabled = control.GetNamedBoolean("enabled", true);
                AutomationProperties.SetName(widget, Read(control, "label"));
                update(control);
                caption.Text = kind == "range" ? Read(control, "output") : Read(control, "suffix");
                caption.Visibility = caption.Text.Length > 0 ? Visibility.Visible : Visibility.Collapsed;
            };
        }

        private static ComboBoxItem UpdateOption(ComboBox combo, int index, string value, string label)
        {
            var item = index < combo.Items.Count ? (ComboBoxItem)combo.Items[index] : null;
            if (item == null)
            {
                item = new ComboBoxItem();
                combo.Items.Add(item);
            }
            item.Tag = value;
            item.Content = label;
            return item;
        }

        private static void UpdateSelection(ComboBox combo, int count, int activeIndex)
        {
            while (combo.Items.Count > count) combo.Items.RemoveAt(combo.Items.Count - 1);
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
            var selected = searching ? -1 : categories.FindIndex(category => category.Id == activeCategory);
            selectingCategory = true;
            try
            {
                CategoriesList.SelectedIndex = selected;
                CompactCategories.SelectedIndex = selected;
            }
            finally { selectingCategory = false; }
        }

        private static bool ContainsQuery(string value, string query)
        {
            return value.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private void OnSearchChanged(object sender, TextChangedEventArgs e)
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
            ContentScroll.ChangeView(null, 0, null, true);
        }

        private void OnSizeChanged(object sender, SizeChangedEventArgs e)
        {
            var compact = e.NewSize.Width < 660;
            if (compact == (CompactCategories.Visibility == Visibility.Visible)) return;
            var categoryHadFocus = CompactCategories.FocusState != FocusState.Unfocused ||
                CategoriesList.FocusState != FocusState.Unfocused || categories.Any(category => category.ListItem.FocusState != FocusState.Unfocused);
            CategoryRail.Visibility = compact ? Visibility.Collapsed : Visibility.Visible;
            CompactCategories.Visibility = compact ? Visibility.Visible : Visibility.Collapsed;
            if (categoryHadFocus)
            {
                if (compact) CompactCategories.Focus(FocusState.Programmatic);
                else CategoriesList.Focus(FocusState.Programmatic);
            }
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

        private void RequestClose()
        {
            foreach (var commit in textCommits) commit();
            CloseRequested?.Invoke(this, EventArgs.Empty);
        }
    }
}

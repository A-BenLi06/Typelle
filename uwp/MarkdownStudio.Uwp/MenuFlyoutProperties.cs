using System;
using Windows.UI;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Automation;
using Windows.UI.Xaml.Controls;
using Windows.UI.Xaml.Media;

namespace MarkdownStudio.Uwp
{
    public static class MenuFlyoutProperties
    {
        public static readonly DependencyProperty GlyphProperty = DependencyProperty.RegisterAttached(
            "Glyph",
            typeof(string),
            typeof(MenuFlyoutProperties),
            new PropertyMetadata(string.Empty));

        public static readonly DependencyProperty ShortcutProperty = DependencyProperty.RegisterAttached(
            "Shortcut",
            typeof(string),
            typeof(MenuFlyoutProperties),
            new PropertyMetadata(string.Empty, OnShortcutChanged));

        public static readonly DependencyProperty ShortcutMarginProperty = DependencyProperty.RegisterAttached(
            "ShortcutMargin",
            typeof(Thickness),
            typeof(MenuFlyoutProperties),
            new PropertyMetadata(new Thickness(0)));

        public static string GetGlyph(DependencyObject obj)
        {
            return (string)obj.GetValue(GlyphProperty) ?? string.Empty;
        }

        public static void SetGlyph(DependencyObject obj, string value)
        {
            obj.SetValue(GlyphProperty, value ?? string.Empty);
        }

        public static string GetShortcut(DependencyObject obj)
        {
            return (string)obj.GetValue(ShortcutProperty) ?? string.Empty;
        }

        public static void SetShortcut(DependencyObject obj, string value)
        {
            obj.SetValue(ShortcutProperty, value ?? string.Empty);
        }

        public static Thickness GetShortcutMargin(DependencyObject obj)
        {
            return (Thickness)obj.GetValue(ShortcutMarginProperty);
        }

        public static void SetShortcutMargin(DependencyObject obj, Thickness value)
        {
            obj.SetValue(ShortcutMarginProperty, value);
        }

        private static void OnShortcutChanged(DependencyObject obj, DependencyPropertyChangedEventArgs e)
        {
            var text = (e.NewValue as string) ?? string.Empty;
            SetShortcutMargin(obj, new Thickness(text.Length == 0 ? 0 : 20, 0, 0, 0));
            AutomationProperties.SetAcceleratorKey(obj, text);
        }
    }

    internal static class NativeMenuStyling
    {
        private static Style FindStyle(string key)
        {
            object style;
            return Application.Current != null && Application.Current.Resources.TryGetValue(key, out style)
                ? style as Style
                : null;
        }

        public static Style BuildPresenterStyle(ElementTheme theme, Color panelColor, Color borderColor, bool highContrast)
        {
            var baseStyle = FindStyle("TypelleMenuFlyoutPresenterStyle");
            var style = baseStyle != null
                ? new Style(typeof(MenuFlyoutPresenter)) { BasedOn = baseStyle }
                : new Style(typeof(MenuFlyoutPresenter));
            style.Setters.Add(new Setter(FrameworkElement.RequestedThemeProperty, theme));
            if (!highContrast)
            {
                style.Setters.Add(new Setter(Control.BackgroundProperty, new SolidColorBrush(panelColor)));
                style.Setters.Add(new Setter(Control.BorderBrushProperty, new SolidColorBrush(borderColor)));
            }
            return style;
        }

        public static void ApplyItemChrome(
            MenuFlyoutItemBase item,
            string glyph,
            string shortcut,
            bool touchDensity,
            bool hideShortcut,
            Color inkColor,
            Color separatorColor,
            bool highContrast)
        {
            if (item == null) return;

            var separator = item as MenuFlyoutSeparator;
            if (separator != null)
            {
                var sepStyle = FindStyle("TypelleMenuFlyoutSeparatorStyle");
                if (sepStyle != null && separator.Style != sepStyle) separator.Style = sepStyle;
                separator.Padding = touchDensity ? new Thickness(10, 6, 10, 6) : new Thickness(10, 4, 10, 4);
                if (highContrast) separator.ClearValue(Control.BackgroundProperty);
                else separator.Background = new SolidColorBrush(separatorColor);
                return;
            }

            string styleKey = null;
            if (item is ToggleMenuFlyoutItem) styleKey = "TypelleToggleMenuFlyoutItemStyle";
            else if (item is MenuFlyoutItem) styleKey = "TypelleMenuFlyoutItemStyle";
            else if (item is MenuFlyoutSubItem) styleKey = "TypelleMenuFlyoutSubItemStyle";

            if (styleKey != null)
            {
                var targetStyle = FindStyle(styleKey);
                if (targetStyle != null && item.Style != targetStyle) item.Style = targetStyle;
            }

            MenuFlyoutProperties.SetGlyph(item, glyph ?? string.Empty);
            MenuFlyoutProperties.SetShortcut(item, hideShortcut ? string.Empty : (shortcut ?? string.Empty));

            item.MinHeight = touchDensity ? 40 : 32;
            item.Padding = touchDensity ? new Thickness(14, 9, 14, 9) : new Thickness(12, 5, 12, 5);
            if (highContrast) item.ClearValue(Control.ForegroundProperty);
            else item.Foreground = new SolidColorBrush(inkColor);
        }

        public static MenuFlyoutItem CreateContextItem(
            string label,
            string glyph,
            string shortcut,
            bool enabled,
            bool touchDensity,
            bool hideShortcut,
            Color inkColor,
            Color separatorColor,
            bool highContrast,
            RoutedEventHandler onClick)
        {
            var item = new MenuFlyoutItem
            {
                Text = label ?? string.Empty,
                IsEnabled = enabled
            };
            if (onClick != null) item.Click += onClick;
            ApplyItemChrome(item, glyph, shortcut, touchDensity, hideShortcut, inkColor, separatorColor, highContrast);
            return item;
        }
    }
}

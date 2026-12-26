using System;
using Windows.UI;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Automation;
using Windows.UI.Xaml.Controls;
using Windows.UI.Xaml.Media;

namespace MarkdownStudio.Uwp
{
    internal static class NativeMenuStyling
    {
        public static Style BuildPresenterStyle(ElementTheme theme, Color panelColor, Color borderColor, bool highContrast)
        {
            var style = new Style(typeof(MenuFlyoutPresenter));
            style.Setters.Add(new Setter(FrameworkElement.RequestedThemeProperty, theme));
            style.Setters.Add(new Setter(Control.BorderThicknessProperty, new Thickness(1)));
            style.Setters.Add(new Setter(Control.PaddingProperty, new Thickness(0, 4, 0, 4)));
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
                separator.Padding = touchDensity ? new Thickness(10, 6, 10, 6) : new Thickness(10, 4, 10, 4);
                if (highContrast) separator.ClearValue(Control.BackgroundProperty);
                else separator.Background = new SolidColorBrush(separatorColor);
                return;
            }

            var hint = hideShortcut ? string.Empty : (shortcut ?? string.Empty);
            AutomationProperties.SetAcceleratorKey(item, hint);
            var command = item as MenuFlyoutItem;
            if (command != null)
            {
                // SDK 14393 predates KeyboardAcceleratorTextOverride. Keep command.Tag for routing.
                command.Template = (ControlTemplate)Application.Current.Resources["TypelleMenuCommandTemplate"];
                var current = command.DataContext as MenuShortcutHint;
                var opacity = highContrast ? 1.0 : 0.75;
                if (current == null || current.Text != hint || current.Opacity != opacity)
                    command.DataContext = new MenuShortcutHint { Text = hint, Opacity = opacity };
            }
            item.MinHeight = touchDensity ? 40 : 32;
            item.Padding = touchDensity ? new Thickness(14, 9, 14, 9) : new Thickness(12, 6, 12, 6);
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

    public sealed class MenuShortcutHint
    {
        public string Text { get; set; }
        public double Opacity { get; set; }
        public Visibility Visibility { get { return string.IsNullOrEmpty(Text) ? Visibility.Collapsed : Visibility.Visible; } }
    }
}

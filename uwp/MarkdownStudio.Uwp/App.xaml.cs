using System;
using System.Collections.Generic;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Windows.ApplicationModel;
using Windows.ApplicationModel.Activation;
using Windows.ApplicationModel.Core;
using Windows.UI.Core;
using Windows.UI.ViewManagement;
using Windows.ApplicationModel.DataTransfer;
using Windows.ApplicationModel.Resources;
using Windows.Security.Cryptography;
using Windows.Storage;
using Windows.Storage.Streams;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Controls;

namespace MarkdownStudio.Uwp
{
    sealed partial class App : Application
    {
        // File activation is delivered on the main dispatcher even after its window closes.
        private static readonly List<int> secondaryViews = new List<int>();

        internal sealed class DocumentWindow
        {
            public string Id = Guid.NewGuid().ToString("N");
            public StorageFile File;
            public string Token;
            public bool ImportDraft;
            public PendingSharedDocument Shared;
        }

        internal static string ProductName => Package.Current.DisplayName;

        internal static string GetNativeString(string key)
        {
            return ResourceLoader.GetForViewIndependentUse().GetString(key);
        }

        internal static string GetProductString(string key)
        {
            return string.Format(GetNativeString(key), ProductName);
        }

        internal sealed class PendingSharedDocument
        {
            public string FileName { get; set; }
            public string Markdown { get; set; }
        }

        private sealed class SharedFilePart
        {
            public string FileName { get; set; }
            public string Markdown { get; set; }
        }

        public App()
        {
            InitializeComponent();
            Suspending += OnSuspending;
        }

        protected override void OnLaunched(LaunchActivatedEventArgs e)
        {
            var rootFrame = Window.Current.Content as Frame;

            if (rootFrame == null)
            {
                rootFrame = new Frame();
                Window.Current.Content = rootFrame;
            }

            if (rootFrame.Content == null)
            {
                rootFrame.Navigate(typeof(MainPage), e.Arguments);
            }

            Window.Current.Activate();
        }

        internal static async Task ShowDocumentWindowAsync(DocumentWindow document)
        {
            var source = ApplicationView.GetForCurrentView().Id;
            if (!Window.Current.Visible && CoreApplication.GetCurrentView().IsMain)
            {
                lock (secondaryViews)
                {
                    if (secondaryViews.Count > 0) source = secondaryViews[secondaryViews.Count - 1];
                }
            }
            var view = CoreApplication.CreateNewView();
            int id = 0;
            try
            {
                await view.Dispatcher.RunAsync(CoreDispatcherPriority.Normal, () =>
                {
                    var frame = new Frame();
                    Window.Current.Content = frame;
                    if (!frame.Navigate(typeof(MainPage), document))
                        throw new InvalidOperationException("Could not initialize the document window.");
                    var appView = ApplicationView.GetForCurrentView();
                    id = appView.Id;
                    lock (secondaryViews) secondaryViews.Add(id);
                    appView.Consolidated += async (sender, args) =>
                    {
                        lock (secondaryViews) secondaryViews.Remove(id);
                        var page = frame.Content as MainPage;
                        try { if (page != null) await page.PersistEditorStateForSuspensionAsync(); }
                        catch (Exception error) { System.Diagnostics.Debug.WriteLine(error); }
                        finally { Window.Current.Close(); }
                    };
                    Window.Current.Activate();
                });
                if (!await ApplicationViewSwitcher.TryShowAsStandaloneAsync(
                    id, ViewSizePreference.Default, source, ViewSizePreference.Default))
                    throw new InvalidOperationException("Windows could not display another document window.");
            }
            catch
            {
                lock (secondaryViews) secondaryViews.Remove(id);
                await view.Dispatcher.RunAsync(CoreDispatcherPriority.Normal, () => Window.Current.Close());
                throw;
            }
        }

        private static async Task ActivateDocumentAsync(DocumentWindow document)
        {
            // A cold activation already owns an empty view. Never navigate an existing editor.
            var frame = Window.Current.Content as Frame;
            if (frame == null || frame.Content == null)
            {
                if (frame == null) Window.Current.Content = frame = new Frame();
                frame.Navigate(typeof(MainPage), document);
                Window.Current.Activate();
                return;
            }
            try { await ShowDocumentWindowAsync(document); }
            catch (Exception error)
            {
                var page = frame.Content as MainPage;
                if (page != null) page.ShowStatus(error.Message);
            }
        }

        protected override async void OnFileActivated(FileActivatedEventArgs e)
        {
            foreach (var item in e.Files)
            {
                var file = item as StorageFile;
                if (file != null) await ActivateDocumentAsync(new DocumentWindow { File = file });
            }
        }

        protected override async void OnShareTargetActivated(ShareTargetActivatedEventArgs e)
        {
            PendingSharedDocument sharedDocument = null;

            try
            {
                sharedDocument = await CreateSharedDocumentAsync(e.ShareOperation.Data);
            }
            catch (Exception ex)
            {
                sharedDocument = CreateShareReadErrorDocument(ex);
            }

            await ActivateDocumentAsync(new DocumentWindow { Shared = sharedDocument });
            e.ShareOperation.ReportCompleted();
        }

        private static async Task SaveViewAsync(CoreApplicationView view)
        {
            try
            {
                Task save = null;
                await view.Dispatcher.RunAsync(CoreDispatcherPriority.Normal, () =>
                {
                    var frame = Window.Current.Content as Frame;
                    var page = frame == null ? null : frame.Content as MainPage;
                    if (page != null) save = page.PersistEditorStateForSuspensionAsync();
                });
                if (save != null) await save;
            }
            catch (Exception error) { System.Diagnostics.Debug.WriteLine(error); }
        }

        private async void OnSuspending(object sender, Windows.ApplicationModel.SuspendingEventArgs e)
        {
            var deferral = e.SuspendingOperation.GetDeferral();
            try
            {
                var saves = new List<Task>();
                foreach (var view in CoreApplication.Views) saves.Add(SaveViewAsync(view));
                await Task.WhenAll(saves);
            }
            finally
            {
                deferral.Complete();
            }
        }

        private static async Task<PendingSharedDocument> CreateSharedDocumentAsync(DataPackageView data)
        {
            var title = data.Properties.Title;
            var markdown = string.Empty;

            if (data.Contains(StandardDataFormats.StorageItems))
            {
                var fileDocument = await CreateSharedFileDocumentAsync(data, title);
                if (fileDocument != null)
                {
                    return fileDocument;
                }
            }

            if (data.Contains(StandardDataFormats.Text))
            {
                markdown = await data.GetTextAsync();
            }
            else if (data.Contains(StandardDataFormats.Html))
            {
                markdown = ConvertSharedHtmlToMarkdown(await data.GetHtmlFormatAsync());
            }
            else if (data.Contains(StandardDataFormats.WebLink))
            {
                var link = await data.GetWebLinkAsync();
                markdown = CreateSharedWebLinkMarkdown(link, title);
            }
            else if (data.Contains(StandardDataFormats.Bitmap))
            {
                markdown = await CreateSharedBitmapMarkdownAsync(await data.GetBitmapAsync(), title);
            }

            if (string.IsNullOrWhiteSpace(markdown))
            {
                markdown = "_Shared content was empty or unsupported._";
            }

            return new PendingSharedDocument
            {
                FileName = NormalizeSharedDocumentName(title),
                Markdown = markdown
            };
        }

        private static string CreateSharedWebLinkMarkdown(Uri link, string title)
        {
            if (link == null)
            {
                return string.Empty;
            }

            var href = NormalizeMarkdownUrl(link.IsAbsoluteUri ? link.AbsoluteUri : link.OriginalString);
            if (string.IsNullOrWhiteSpace(href))
            {
                return string.Empty;
            }

            var label = SanitizeMarkdownLabel(title);
            if (string.IsNullOrWhiteSpace(label))
            {
                label = SanitizeMarkdownLabel(link.IsAbsoluteUri && !string.IsNullOrWhiteSpace(link.Host)
                    ? link.Host
                    : href);
            }

            return "[" + label + "](" + href + ")";
        }

        private static async Task<PendingSharedDocument> CreateSharedFileDocumentAsync(DataPackageView data, string title)
        {
            var items = await data.GetStorageItemsAsync();
            var parts = new List<SharedFilePart>();
            foreach (var item in items)
            {
                var file = item as StorageFile;
                if (file == null)
                {
                    continue;
                }

                if (IsSupportedSharedTextFile(file))
                {
                    var markdown = await FileIO.ReadTextAsync(file);
                    if (string.IsNullOrWhiteSpace(markdown))
                    {
                        markdown = "_Shared file was empty._";
                    }

                    parts.Add(new SharedFilePart
                    {
                        FileName = file.Name,
                        Markdown = markdown
                    });
                    continue;
                }

                if (IsSupportedSharedImageFile(file))
                {
                    var markdown = await CreateSharedImageMarkdownAsync(file);
                    if (string.IsNullOrWhiteSpace(markdown))
                    {
                        markdown = "_Shared image was empty or unsupported._";
                    }

                    parts.Add(new SharedFilePart
                    {
                        FileName = file.Name,
                        Markdown = markdown
                    });
                    continue;
                }
            }

            if (parts.Count == 0)
            {
                return null;
            }

            if (parts.Count == 1)
            {
                var part = parts[0];
                return new PendingSharedDocument
                {
                    FileName = NormalizeSharedDocumentName(part.FileName),
                    Markdown = part.Markdown
                };
            }

            return CreateCombinedSharedFileDocument(title, parts);
        }

        private static PendingSharedDocument CreateCombinedSharedFileDocument(string title, IList<SharedFilePart> parts)
        {
            var builder = new StringBuilder();
            builder.AppendLine("# Shared files");

            foreach (var part in parts)
            {
                builder.AppendLine();
                builder.Append("## ");
                builder.AppendLine(SanitizeMarkdownHeading(part.FileName));
                builder.AppendLine();
                builder.AppendLine((part.Markdown ?? string.Empty).Trim());
            }

            return new PendingSharedDocument
            {
                FileName = NormalizeSharedDocumentName(string.IsNullOrWhiteSpace(title) ? "Shared files.md" : title),
                Markdown = builder.ToString().Trim()
            };
        }

        private static async Task<string> CreateSharedImageMarkdownAsync(StorageFile file)
        {
            var buffer = await FileIO.ReadBufferAsync(file);
            if (buffer == null || buffer.Length == 0)
            {
                return string.Empty;
            }

            var mimeType = GetImageMimeType(file.FileType);
            var altText = SanitizeMarkdownImageAlt(file.DisplayName);
            return CreateMarkdownImageDataUri(altText, mimeType, CryptographicBuffer.EncodeToBase64String(buffer));
        }

        private static async Task<string> CreateSharedBitmapMarkdownAsync(RandomAccessStreamReference imageReference, string title)
        {
            if (imageReference == null)
            {
                return string.Empty;
            }

            using (var stream = await imageReference.OpenReadAsync())
            {
                if (stream == null || stream.Size == 0 || stream.Size > uint.MaxValue)
                {
                    return string.Empty;
                }

                var buffer = new Windows.Storage.Streams.Buffer((uint)stream.Size);
                await stream.ReadAsync(buffer, buffer.Capacity, InputStreamOptions.None);
                var contentType = string.IsNullOrWhiteSpace(stream.ContentType) ? "image/png" : stream.ContentType;
                var altText = SanitizeMarkdownImageAlt(title);
                return CreateMarkdownImageDataUri(altText, NormalizeImageContentType(contentType), CryptographicBuffer.EncodeToBase64String(buffer));
            }
        }

        private static string CreateMarkdownImageDataUri(string altText, string mimeType, string base64)
        {
            if (string.IsNullOrWhiteSpace(base64))
            {
                return string.Empty;
            }

            return "![" + SanitizeMarkdownImageAlt(altText) + "](data:" + NormalizeImageContentType(mimeType) + ";base64," + base64 + ")";
        }

        private static string ConvertSharedHtmlToMarkdown(string htmlFormat)
        {
            var fragment = HtmlFormatHelper.GetStaticFragment(htmlFormat ?? string.Empty);
            if (string.IsNullOrWhiteSpace(fragment))
            {
                return string.Empty;
            }

            var markdown = fragment.Replace("\r\n", "\n").Replace("\r", "\n");
            markdown = Regex.Replace(markdown, @"(?is)<!--.*?-->", string.Empty);
            markdown = Regex.Replace(markdown, @"(?is)<(script|style|head|meta|link)\b[^>]*>.*?</\1>", string.Empty);

            var protectedBlocks = new List<string>();
            markdown = Regex.Replace(markdown, @"(?is)<pre\b[^>]*>(.*?)</pre>", match =>
            {
                var language = GetCodeLanguage(match.Groups[1].Value);
                var code = StripHtmlForCode(match.Groups[1].Value);
                var fence = string.IsNullOrWhiteSpace(language) ? "```" : "```" + language;
                return ProtectMarkdownBlock(protectedBlocks, "\n\n" + fence + "\n" + code + "\n```\n\n");
            });

            for (var level = 1; level <= 6; level += 1)
            {
                var headingLevel = level;
                markdown = Regex.Replace(
                    markdown,
                    @"(?is)<h" + headingLevel + @"\b[^>]*>(.*?)</h" + headingLevel + @">",
                    match => "\n\n" + new string('#', headingLevel) + " " + ConvertInlineHtmlToMarkdown(match.Groups[1].Value) + "\n\n");
            }

            markdown = Regex.Replace(markdown, @"(?is)<blockquote\b[^>]*>(.*?)</blockquote>", match =>
            {
                var quote = NormalizeMarkdownText(ConvertHtmlBlockToMarkdown(match.Groups[1].Value));
                if (string.IsNullOrWhiteSpace(quote))
                {
                    return "\n\n";
                }

                return "\n\n" + PrefixMarkdownQuote(quote) + "\n\n";
            });

            markdown = Regex.Replace(markdown, @"(?is)<li\b[^>]*>(.*?)</li>", match =>
                "\n- " + ConvertInlineHtmlToMarkdown(match.Groups[1].Value));
            markdown = Regex.Replace(markdown, @"(?is)</?(ul|ol)\b[^>]*>", "\n");

            markdown = ConvertHtmlBlockToMarkdown(markdown);

            for (var index = 0; index < protectedBlocks.Count; index += 1)
            {
                markdown = markdown.Replace(CreateMarkdownBlockToken(index), protectedBlocks[index]);
            }

            return NormalizeMarkdownText(markdown);
        }

        private static string ConvertHtmlBlockToMarkdown(string html)
        {
            var markdown = html ?? string.Empty;
            markdown = Regex.Replace(markdown, @"(?is)<br\s*/?>", "\n");
            markdown = Regex.Replace(markdown, @"(?is)</(p|div|section|article|header|footer|main|aside|figure|figcaption|tr)\s*>", "\n\n");
            markdown = Regex.Replace(markdown, @"(?is)<(p|div|section|article|header|footer|main|aside|figure|figcaption|tr)\b[^>]*>", "\n\n");
            markdown = Regex.Replace(markdown, @"(?is)<(td|th)\b[^>]*>", " | ");
            markdown = Regex.Replace(markdown, @"(?is)</(td|th)>", " ");
            markdown = ConvertInlineHtmlPreservingWhitespace(markdown);
            markdown = Regex.Replace(markdown, @"(?is)<[^>]+>", " ");
            return DecodeHtml(markdown);
        }

        private static string ConvertInlineHtmlPreservingWhitespace(string html)
        {
            var markdown = html ?? string.Empty;
            markdown = Regex.Replace(markdown, @"(?is)<img\b([^>]*)>", match => CreateMarkdownImage(match.Groups[1].Value));
            markdown = Regex.Replace(markdown, @"(?is)<a\b([^>]*)>(.*?)</a>", match =>
                CreateMarkdownLink(match.Groups[1].Value, ConvertInlineHtmlToMarkdown(match.Groups[2].Value)));
            markdown = Regex.Replace(markdown, @"(?is)<code\b[^>]*>(.*?)</code>", match =>
                "`" + EscapeMarkdownCode(StripHtmlForInline(match.Groups[1].Value)) + "`");
            markdown = Regex.Replace(markdown, @"(?is)<(strong|b)\b[^>]*>(.*?)</\1>", match =>
                "**" + ConvertInlineHtmlToMarkdown(match.Groups[2].Value) + "**");
            markdown = Regex.Replace(markdown, @"(?is)<(em|i)\b[^>]*>(.*?)</\1>", match =>
                "*" + ConvertInlineHtmlToMarkdown(match.Groups[2].Value) + "*");
            markdown = Regex.Replace(markdown, @"(?is)<(del|s)\b[^>]*>(.*?)</\1>", match =>
                "~~" + ConvertInlineHtmlToMarkdown(match.Groups[2].Value) + "~~");
            markdown = Regex.Replace(markdown, @"(?is)<mark\b[^>]*>(.*?)</mark>", match =>
                "==" + ConvertInlineHtmlToMarkdown(match.Groups[1].Value) + "==");
            return markdown;
        }

        private static string ConvertInlineHtmlToMarkdown(string html)
        {
            var markdown = ConvertInlineHtmlPreservingWhitespace(html);
            markdown = Regex.Replace(markdown, @"(?is)<br\s*/?>", " ");
            markdown = Regex.Replace(markdown, @"(?is)<[^>]+>", " ");
            markdown = DecodeHtml(markdown);
            return Regex.Replace(markdown, @"\s+", " ").Trim();
        }

        private static string CreateMarkdownImage(string attributes)
        {
            var source = NormalizeMarkdownUrl(GetHtmlAttribute(attributes, "src"));
            if (string.IsNullOrWhiteSpace(source))
            {
                return string.Empty;
            }

            var alt = SanitizeMarkdownLabel(GetHtmlAttribute(attributes, "alt"));
            var title = SanitizeMarkdownTitle(GetHtmlAttribute(attributes, "title"));
            return string.IsNullOrWhiteSpace(title)
                ? "![" + alt + "](" + source + ")"
                : "![" + alt + "](" + source + " \"" + title + "\")";
        }

        private static string CreateMarkdownLink(string attributes, string label)
        {
            var href = NormalizeMarkdownUrl(GetHtmlAttribute(attributes, "href"));
            var text = string.IsNullOrWhiteSpace(label) ? href : SanitizeMarkdownLabel(label);
            if (string.IsNullOrWhiteSpace(href))
            {
                return text;
            }

            var title = SanitizeMarkdownTitle(GetHtmlAttribute(attributes, "title"));
            return string.IsNullOrWhiteSpace(title)
                ? "[" + text + "](" + href + ")"
                : "[" + text + "](" + href + " \"" + title + "\")";
        }

        private static string GetHtmlAttribute(string attributes, string name)
        {
            var match = Regex.Match(
                attributes ?? string.Empty,
                name + @"\s*=\s*(?:""([^""]*)""|'([^']*)'|([^\s>]+))",
                RegexOptions.IgnoreCase);
            if (!match.Success)
            {
                return string.Empty;
            }

            for (var index = 1; index <= 3; index += 1)
            {
                if (match.Groups[index].Success)
                {
                    return DecodeHtml(match.Groups[index].Value).Trim();
                }
            }

            return string.Empty;
        }

        private static string GetCodeLanguage(string html)
        {
            var codeMatch = Regex.Match(html ?? string.Empty, @"(?is)<code\b([^>]*)>");
            if (!codeMatch.Success)
            {
                return string.Empty;
            }

            var className = GetHtmlAttribute(codeMatch.Groups[1].Value, "class");
            var languageMatch = Regex.Match(className, @"(?:^|\s)(?:language-|lang-)([A-Za-z0-9_#+.-]+)", RegexOptions.IgnoreCase);
            return languageMatch.Success ? languageMatch.Groups[1].Value : string.Empty;
        }

        private static string StripHtmlForInline(string html)
        {
            var text = Regex.Replace(html ?? string.Empty, @"(?is)<br\s*/?>", " ");
            text = Regex.Replace(text, @"(?is)<[^>]+>", " ");
            text = DecodeHtml(text);
            return Regex.Replace(text, @"\s+", " ").Trim();
        }

        private static string StripHtmlForCode(string html)
        {
            var text = Regex.Replace(html ?? string.Empty, @"(?is)<br\s*/?>", "\n");
            text = Regex.Replace(text, @"(?is)</(p|div|li|tr)\s*>", "\n");
            text = Regex.Replace(text, @"(?is)<[^>]+>", string.Empty);
            text = DecodeHtml(text).Replace("\r\n", "\n").Replace("\r", "\n");
            return text.Trim('\n');
        }

        private static string ProtectMarkdownBlock(IList<string> blocks, string value)
        {
            var token = CreateMarkdownBlockToken(blocks.Count);
            blocks.Add(value);
            return token;
        }

        private static string CreateMarkdownBlockToken(int index)
        {
            return "\uE000MD_BLOCK_" + index + "\uE001";
        }

        private static string PrefixMarkdownQuote(string markdown)
        {
            var lines = markdown.Replace("\r\n", "\n").Replace("\r", "\n").Split('\n');
            for (var index = 0; index < lines.Length; index += 1)
            {
                lines[index] = string.IsNullOrWhiteSpace(lines[index]) ? ">" : "> " + lines[index].TrimEnd();
            }

            return string.Join("\n", lines);
        }

        private static string NormalizeMarkdownText(string markdown)
        {
            var text = DecodeHtml(markdown ?? string.Empty).Replace("\r\n", "\n").Replace("\r", "\n");
            text = Regex.Replace(text, @"[ \t]+\n", "\n");
            text = Regex.Replace(text, @"\n[ \t]+", "\n");
            text = Regex.Replace(text, @"\n{3,}", "\n\n");
            return text.Trim();
        }

        private static string NormalizeMarkdownUrl(string value)
        {
            return (value ?? string.Empty).Trim()
                .Replace(" ", "%20")
                .Replace(")", "%29")
                .Replace("(", "%28");
        }

        private static string SanitizeMarkdownLabel(string value)
        {
            return (value ?? string.Empty).Replace("[", "\\[").Replace("]", "\\]").Trim();
        }

        private static string SanitizeMarkdownTitle(string value)
        {
            return (value ?? string.Empty).Replace("\"", "'").Replace("\r", " ").Replace("\n", " ").Trim();
        }

        private static string EscapeMarkdownCode(string value)
        {
            return (value ?? string.Empty).Replace("`", "\\`");
        }

        private static string DecodeHtml(string value)
        {
            return System.Net.WebUtility.HtmlDecode(value ?? string.Empty) ?? string.Empty;
        }

        private static bool IsSupportedSharedTextFile(StorageFile file)
        {
            var fileType = file.FileType;
            return string.Equals(fileType, ".md", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileType, ".markdown", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileType, ".txt", StringComparison.OrdinalIgnoreCase);
        }

        private static bool IsSupportedSharedImageFile(StorageFile file)
        {
            var fileType = file.FileType;
            return string.Equals(fileType, ".png", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileType, ".jpg", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileType, ".jpeg", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileType, ".gif", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileType, ".bmp", StringComparison.OrdinalIgnoreCase);
        }

        private static string GetImageMimeType(string fileType)
        {
            if (string.Equals(fileType, ".jpg", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileType, ".jpeg", StringComparison.OrdinalIgnoreCase))
            {
                return "image/jpeg";
            }

            if (string.Equals(fileType, ".gif", StringComparison.OrdinalIgnoreCase))
            {
                return "image/gif";
            }

            if (string.Equals(fileType, ".bmp", StringComparison.OrdinalIgnoreCase))
            {
                return "image/bmp";
            }

            return "image/png";
        }

        private static string NormalizeImageContentType(string contentType)
        {
            var value = (contentType ?? string.Empty).Trim().ToLowerInvariant();
            var separator = value.IndexOf(';');
            if (separator >= 0)
            {
                value = value.Substring(0, separator).Trim();
            }

            return value.StartsWith("image/", StringComparison.OrdinalIgnoreCase) ? value : "image/png";
        }

        private static string SanitizeMarkdownImageAlt(string value)
        {
            var text = string.IsNullOrWhiteSpace(value) ? "shared image" : value.Trim();
            return text.Replace("[", "\\[")
                .Replace("]", "\\]")
                .Replace("\r", " ")
                .Replace("\n", " ");
        }

        private static string SanitizeMarkdownHeading(string value)
        {
            var text = string.IsNullOrWhiteSpace(value) ? "Shared item" : value.Trim();
            text = text.Replace("\r", " ")
                .Replace("\n", " ")
                .TrimStart('#')
                .Trim();
            return string.IsNullOrWhiteSpace(text) ? "Shared item" : text;
        }

        private static PendingSharedDocument CreateShareReadErrorDocument(Exception ex)
        {
            return new PendingSharedDocument
            {
                FileName = "Shared document.md",
                Markdown = "_" + GetProductString("SharedContentReadError") + "_\n\n" + ex.Message
            };
        }

        private static string NormalizeSharedDocumentName(string title)
        {
            var name = string.IsNullOrWhiteSpace(title) ? "Shared document" : title.Trim();
            foreach (var invalid in System.IO.Path.GetInvalidFileNameChars())
            {
                name = name.Replace(invalid, '-');
            }

            return name.EndsWith(".md", StringComparison.OrdinalIgnoreCase) ||
                name.EndsWith(".markdown", StringComparison.OrdinalIgnoreCase) ||
                name.EndsWith(".txt", StringComparison.OrdinalIgnoreCase)
                ? name
                : name + ".md";
        }
    }
}

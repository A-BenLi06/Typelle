using System;
using System.Threading.Tasks;
using Windows.ApplicationModel.Activation;
using Windows.ApplicationModel.DataTransfer;
using Windows.Storage;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Controls;

namespace MarkdownStudio.Uwp
{
    sealed partial class App : Application
    {
        internal static StorageFile PendingActivatedFile { get; private set; }
        private static PendingSharedDocument pendingSharedDocument;

        internal sealed class PendingSharedDocument
        {
            public string FileName { get; set; }
            public string Markdown { get; set; }
        }

        internal static StorageFile TakePendingActivatedFile()
        {
            var file = PendingActivatedFile;
            PendingActivatedFile = null;
            return file;
        }

        internal static PendingSharedDocument TakePendingSharedDocument()
        {
            var document = pendingSharedDocument;
            pendingSharedDocument = null;
            return document;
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

        protected override void OnFileActivated(FileActivatedEventArgs e)
        {
            var rootFrame = Window.Current.Content as Frame;

            if (rootFrame == null)
            {
                rootFrame = new Frame();
                Window.Current.Content = rootFrame;
            }

            var file = e.Files.Count > 0 ? e.Files[0] as StorageFile : null;
            PendingActivatedFile = file;

            if (rootFrame.Content == null)
            {
                rootFrame.Navigate(typeof(MainPage), file);
            }
            else
            {
                var page = rootFrame.Content as MainPage;
                if (page != null && file != null)
                {
                    page.OpenActivatedFile(file);
                    PendingActivatedFile = null;
                }
                else if (file != null)
                {
                    rootFrame.Navigate(typeof(MainPage), file);
                }
            }

            Window.Current.Activate();
        }

        protected override async void OnShareTargetActivated(ShareTargetActivatedEventArgs e)
        {
            var rootFrame = Window.Current.Content as Frame;

            if (rootFrame == null)
            {
                rootFrame = new Frame();
                Window.Current.Content = rootFrame;
            }

            PendingSharedDocument sharedDocument = null;

            try
            {
                sharedDocument = await CreateSharedDocumentAsync(e.ShareOperation.Data);
            }
            catch (Exception ex)
            {
                sharedDocument = CreateShareReadErrorDocument(ex);
            }

            e.ShareOperation.ReportCompleted();

            pendingSharedDocument = sharedDocument;

            if (rootFrame.Content == null)
            {
                rootFrame.Navigate(typeof(MainPage), sharedDocument);
            }
            else
            {
                var page = rootFrame.Content as MainPage;
                if (page != null && sharedDocument != null)
                {
                    page.OpenSharedDocument(sharedDocument);
                    pendingSharedDocument = null;
                }
                else if (sharedDocument != null)
                {
                    rootFrame.Navigate(typeof(MainPage), sharedDocument);
                }
            }

            Window.Current.Activate();
        }

        private async void OnSuspending(object sender, Windows.ApplicationModel.SuspendingEventArgs e)
        {
            var deferral = e.SuspendingOperation.GetDeferral();
            try
            {
                var rootFrame = Window.Current.Content as Frame;
                var page = rootFrame == null ? null : rootFrame.Content as MainPage;
                if (page != null)
                {
                    await page.PersistEditorStateForSuspensionAsync();
                }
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
                var fileDocument = await CreateSharedFileDocumentAsync(data);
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
                markdown = HtmlFormatHelper.GetStaticFragment(await data.GetHtmlFormatAsync());
            }
            else if (data.Contains(StandardDataFormats.WebLink))
            {
                var link = await data.GetWebLinkAsync();
                markdown = link == null ? string.Empty : link.AbsoluteUri;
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

        private static async Task<PendingSharedDocument> CreateSharedFileDocumentAsync(DataPackageView data)
        {
            var items = await data.GetStorageItemsAsync();
            foreach (var item in items)
            {
                var file = item as StorageFile;
                if (file == null || !IsSupportedSharedFile(file))
                {
                    continue;
                }

                var markdown = await FileIO.ReadTextAsync(file);
                if (string.IsNullOrWhiteSpace(markdown))
                {
                    markdown = "_Shared file was empty._";
                }

                return new PendingSharedDocument
                {
                    FileName = NormalizeSharedDocumentName(file.Name),
                    Markdown = markdown
                };
            }

            return null;
        }

        private static bool IsSupportedSharedFile(StorageFile file)
        {
            var fileType = file.FileType;
            return string.Equals(fileType, ".md", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileType, ".markdown", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileType, ".txt", StringComparison.OrdinalIgnoreCase);
        }

        private static PendingSharedDocument CreateShareReadErrorDocument(Exception ex)
        {
            return new PendingSharedDocument
            {
                FileName = "Shared document.md",
                Markdown = "_Typora Markdown Studio could not read the shared content._\n\n" + ex.Message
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

using Windows.ApplicationModel.Activation;
using Windows.Storage;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Controls;

namespace MarkdownStudio.Uwp
{
    sealed partial class App : Application
    {
        internal static StorageFile PendingActivatedFile { get; private set; }

        internal static StorageFile TakePendingActivatedFile()
        {
            var file = PendingActivatedFile;
            PendingActivatedFile = null;
            return file;
        }

        public App()
        {
            InitializeComponent();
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
    }
}

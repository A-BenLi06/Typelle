#if DEBUG
using System;
using System.Diagnostics;
using System.Text;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Controls;

namespace MarkdownStudio.Uwp
{
    // Set Request in a stopped C# frame, then resume the app. Windows UI calls
    // run on the timer's UI thread, outside debugger function evaluation.
    internal static class NativeDebugHarness
    {
        private static WebView editor;
        private static DispatcherTimer timer;

        public static string Request;
        public static string Result;
        public static string Error;
        public static string ResultBase64;
        public static int Pending;
        public static int RequestId;
        public static int ResultLength;
        public static int ResultBase64Length;

        public static void Attach(WebView webView)
        {
            if (timer != null)
            {
                timer.Stop();
                timer.Tick -= OnTick;
            }
            editor = webView;
            timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(100) };
            timer.Tick += OnTick;
            timer.Start();
        }

        private static async void OnTick(object sender, object args)
        {
            if (Pending != 0 || Request == null)
            {
                return;
            }
            var script = Request;
            Request = null;
            Pending = 1;
            RequestId += 1;
            Result = null;
            Error = null;
            ResultLength = 0;
            ResultBase64 = null;
            ResultBase64Length = 0;
            try
            {
                Result = await editor.InvokeScriptAsync("eval", new[] { script });
                ResultLength = Result == null ? 0 : Result.Length;
                ResultBase64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(Result ?? string.Empty));
                ResultBase64Length = ResultBase64.Length;
            }
            catch (Exception error)
            {
                Error = error.GetType().FullName + ": " + error.Message;
            }
            finally
            {
                Pending = 0;
                OnCompleted();
            }
        }

        private static void OnCompleted()
        {
            // A synchronous breakpoint here observes completed data and permits
            // the next request without stepping through an async state machine.
            Debug.WriteLine("Native WebView evaluation completed.");
        }
    }
}
#endif

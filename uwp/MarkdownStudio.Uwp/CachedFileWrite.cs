using System;
using System.Threading.Tasks;
using Windows.Storage;
using Windows.Storage.Provider;

namespace MarkdownStudio.Uwp
{
    internal static class CachedFileWrite
    {
        internal static bool IsComplete(FileUpdateStatus status)
        {
            return status == FileUpdateStatus.Complete || status == FileUpdateStatus.CompleteAndRenamed;
        }

        internal static Task<FileUpdateStatus> WriteAsync(StorageFile file, Func<Task> write)
        {
            return WriteAsync(() => CachedFileManager.DeferUpdates(file), write,
                async () => await CachedFileManager.CompleteUpdatesAsync(file));
        }

        internal static async Task<FileUpdateStatus> WriteAsync(Action defer, Func<Task> write, Func<Task<FileUpdateStatus>> complete)
        {
            defer();
            try
            {
                await write();
            }
            catch
            {
                // FileIO rolls back a failed local write. Best-effort completion
                // releases the deferral without replacing the original error.
                try { await complete(); }
                catch (Exception error) { System.Diagnostics.Debug.WriteLine("Cached file update cleanup: " + error.Message); }
                throw;
            }

            return await complete();
        }
    }
}

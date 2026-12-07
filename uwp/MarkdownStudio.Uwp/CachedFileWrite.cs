using System;
using System.Text;
using System.Threading.Tasks;
using Windows.Storage;
using Windows.Storage.Provider;
using Windows.Storage.Streams;

namespace MarkdownStudio.Uwp
{
    internal static class CachedFileWrite
    {
        private static readonly UTF8Encoding Utf8NoBom = new UTF8Encoding(false);

        internal static bool IsComplete(FileUpdateStatus status)
        {
            return status == FileUpdateStatus.Complete || status == FileUpdateStatus.CompleteAndRenamed;
        }

        internal static Task<FileUpdateStatus> WriteTextAsync(StorageFile file, string text)
        {
            var payload = text ?? string.Empty;
            return WriteAsync(
                file,
                () => WriteWithFallbackAsync(
                    () => FileIO.WriteTextAsync(file, payload).AsTask(),
                    () => WriteBytesDirectlyAsync(file, Utf8NoBom.GetBytes(payload))));
        }

        internal static Task<FileUpdateStatus> WriteBufferAsync(StorageFile file, IBuffer bytes)
        {
            return WriteAsync(
                file,
                () => WriteWithFallbackAsync(
                    () => FileIO.WriteBufferAsync(file, bytes).AsTask(),
                    () => WriteBufferDirectlyAsync(file, bytes)));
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

        private static async Task WriteWithFallbackAsync(Func<Task> primary, Func<Task> fallback)
        {
            try
            {
                await primary();
                return;
            }
            catch (Exception primaryError)
            {
                System.Diagnostics.Debug.WriteLine("Primary StorageFile write failed, retrying direct stream write: " + primaryError.Message);
            }

            var delaysMs = new[] { 100, 200 };
            for (var attempt = 0; ; attempt++)
            {
                try
                {
                    await fallback();
                    return;
                }
                catch (Exception ex) when (attempt < delaysMs.Length && IsTransientWriteError(ex))
                {
                    await Task.Delay(delaysMs[attempt]);
                }
            }
        }

        private static bool IsTransientWriteError(Exception ex)
        {
            var hr = ex.HResult;
            return hr == unchecked((int)0x80070020) ||
                hr == unchecked((int)0x80070021) ||
                hr == unchecked((int)0x80070005) ||
                hr == unchecked((int)0x80070497) ||
                hr == unchecked((int)0x80070188);
        }

        private static async Task<IRandomAccessStream> OpenDirectWriteStreamAsync(StorageFile file)
        {
            try
            {
                // StorageOpenOptions.AllowReadersAndWriters (2) was added in SDK 14393; fall back on older builds.
                return await file.OpenAsync(FileAccessMode.ReadWrite, (StorageOpenOptions)2);
            }
            catch (Exception)
            {
                return await file.OpenAsync(FileAccessMode.ReadWrite);
            }
        }

        private static async Task WriteBytesDirectlyAsync(StorageFile file, byte[] bytes)
        {
            using (var stream = await OpenDirectWriteStreamAsync(file))
            {
                stream.Size = 0;
                using (var output = stream.GetOutputStreamAt(0))
                using (var writer = new DataWriter(output))
                {
                    if (bytes != null && bytes.Length > 0) writer.WriteBytes(bytes);
                    await writer.StoreAsync();
                    writer.DetachStream();
                    await output.FlushAsync();
                }
                await stream.FlushAsync();
            }
        }

        private static async Task WriteBufferDirectlyAsync(StorageFile file, IBuffer bytes)
        {
            using (var stream = await OpenDirectWriteStreamAsync(file))
            {
                stream.Size = 0;
                using (var output = stream.GetOutputStreamAt(0))
                {
                    if (bytes != null && bytes.Length > 0) await output.WriteAsync(bytes);
                    await output.FlushAsync();
                }
                await stream.FlushAsync();
            }
        }
    }
}

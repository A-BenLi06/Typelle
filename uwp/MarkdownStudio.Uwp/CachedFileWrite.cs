using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Windows.Storage;
using Windows.Storage.Provider;
using Windows.Storage.Streams;

namespace MarkdownStudio.Uwp
{
    internal static class CachedFileWrite
    {
        private static readonly UTF8Encoding Utf8NoBom = new UTF8Encoding(false);
        private static readonly SemaphoreSlim DiagnosticLogLock = new SemaphoreSlim(1, 1);
        private const int DiagnosticLogMaxChars = 16384;

        [ComImport]
        [Guid("5CA296B2-2C25-4D22-B785-B885C8201E6A")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IStorageItemHandleAccess
        {
            [PreserveSig]
            int Create(
                uint accessOptions,
                uint sharingOptions,
                uint options,
                IntPtr oplockBreakingHandler,
                out IntPtr interopHandle);
        }

        [DllImport("api-ms-win-core-file-l1-1-0.dll", SetLastError = true)]
        private static extern bool SetFilePointerEx(IntPtr hFile, long liDistanceToMove, out long lpNewFilePointer, uint dwMoveMethod);

        [DllImport("api-ms-win-core-file-l1-1-0.dll", SetLastError = true)]
        private static extern bool SetEndOfFile(IntPtr hFile);

        [DllImport("api-ms-win-core-file-l1-1-0.dll", SetLastError = true)]
        private static extern bool WriteFile(IntPtr hFile, byte[] lpBuffer, uint nNumberOfBytesToWrite, out uint lpNumberOfBytesWritten, IntPtr lpOverlapped);

        [DllImport("api-ms-win-core-file-l1-1-0.dll", SetLastError = true)]
        private static extern bool FlushFileBuffers(IntPtr hFile);

        [DllImport("api-ms-win-core-handle-l1-1-0.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr hObject);

        internal static bool IsComplete(FileUpdateStatus status)
        {
            return status == FileUpdateStatus.Complete || status == FileUpdateStatus.CompleteAndRenamed;
        }

        internal static Task<FileUpdateStatus> WriteTextAsync(StorageFile file, string text)
        {
            var bytes = Utf8NoBom.GetBytes(text ?? string.Empty);
            return WriteBytesResilientAsync(file, bytes);
        }

        internal static Task<FileUpdateStatus> WriteBufferAsync(StorageFile file, IBuffer bytes)
        {
            return WriteBytesResilientAsync(file, ToByteArray(bytes));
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

        internal static async Task LogDiagnosticEventAsync(string message)
        {
            await AppendDiagnosticLogAsync(string.Format("{0:O} event {1}", DateTimeOffset.UtcNow, message));
        }

        private static byte[] ToByteArray(IBuffer bytes)
        {
            if (bytes == null || bytes.Length == 0) return new byte[0];
            var data = new byte[bytes.Length];
            using (var reader = DataReader.FromBuffer(bytes))
            {
                reader.ReadBytes(data);
            }
            return data;
        }

        private static async Task<FileUpdateStatus> WriteBytesResilientAsync(StorageFile file, byte[] bytes)
        {
            if (file == null) throw new ArgumentNullException("file");
            var payload = bytes ?? new byte[0];
            var trace = new List<string>();
            Exception lastError = null;
            string lastStrategy = null;
            var fallbackUsed = false;

            // Strategy 1: Deferred FileIO.WriteBytesAsync
            try
            {
                var status = await WriteAsync(file, () => FileIO.WriteBytesAsync(file, payload).AsTask());
                if (IsComplete(status))
                {
                    await VerifyWrittenLengthAsync(file, payload.Length);
                    trace.Add("deferred-fileio=ok(" + status + ")");
                    return status;
                }
                fallbackUsed = true;
                trace.Add("deferred-fileio=incomplete(" + status + ")");
                lastStrategy = "deferred-fileio";
                lastError = new IOException("Deferred FileIO returned status " + status + ".");
            }
            catch (Exception ex)
            {
                fallbackUsed = true;
                lastError = ex;
                lastStrategy = "deferred-fileio";
                trace.Add(FormatFailure("deferred-fileio", ex));
            }

            // Strategy 2: Deferred direct stream write
            try
            {
                var status = await WriteAsync(file, () => WriteBytesDirectlyAsync(file, payload));
                if (IsComplete(status))
                {
                    await VerifyWrittenLengthAsync(file, payload.Length);
                    trace.Add("deferred-stream=ok(" + status + ")");
                    await RecordDiagnosticTraceAsync(file, payload.Length, trace);
                    return status;
                }
                trace.Add("deferred-stream=incomplete(" + status + ")");
                lastStrategy = "deferred-stream";
                lastError = new IOException("Deferred stream returned status " + status + ".");
            }
            catch (Exception ex)
            {
                lastError = ex;
                lastStrategy = "deferred-stream";
                trace.Add(FormatFailure("deferred-stream", ex));
            }

            // Strategy 3: Un-deferred local temp file + CopyAndReplaceAsync (avoids CachedFileManager deferral locks on CFAPI)
            try
            {
                await ExecuteWithTransientRetriesAsync(() => WriteViaLocalCopyAndReplaceAsync(file, payload));
                await VerifyWrittenLengthAsync(file, payload.Length);
                trace.Add("undeferred-copy-replace=ok");
                await RecordDiagnosticTraceAsync(file, payload.Length, trace);
                return FileUpdateStatus.Complete;
            }
            catch (Exception ex)
            {
                lastError = ex;
                lastStrategy = "undeferred-copy-replace";
                trace.Add(FormatFailure("undeferred-copy-replace", ex));
            }

            // Strategy 4: Un-deferred direct stream write
            try
            {
                await ExecuteWithTransientRetriesAsync(() => WriteBytesDirectlyAsync(file, payload));
                await VerifyWrittenLengthAsync(file, payload.Length);
                trace.Add("undeferred-stream=ok");
                await RecordDiagnosticTraceAsync(file, payload.Length, trace);
                return FileUpdateStatus.Complete;
            }
            catch (Exception ex)
            {
                lastError = ex;
                lastStrategy = "undeferred-stream";
                trace.Add(FormatFailure("undeferred-stream", ex));
            }

            // Strategy 5: Un-deferred Win32 brokered handle via IStorageItemHandleAccess
            try
            {
                await ExecuteWithTransientRetriesAsync(() => WriteViaBrokeredHandleAsync(file, payload));
                await VerifyWrittenLengthAsync(file, payload.Length);
                trace.Add("undeferred-broker-handle=ok");
                await RecordDiagnosticTraceAsync(file, payload.Length, trace);
                return FileUpdateStatus.Complete;
            }
            catch (Exception ex)
            {
                lastError = ex;
                lastStrategy = "undeferred-broker-handle";
                trace.Add(FormatFailure("undeferred-broker-handle", ex));
            }

            if (fallbackUsed)
            {
                await RecordDiagnosticTraceAsync(file, payload.Length, trace);
            }

            var errorCode = lastError != null ? string.Format("0x{0:X8}", lastError.HResult) : "0x00000000";
            var summary = string.Format(
                "All write strategies failed (last={0}, hr={1}): {2}",
                lastStrategy ?? "unknown",
                errorCode,
                lastError != null ? lastError.Message : "Unknown error");
            throw new IOException(summary, lastError);
        }

        private static async Task ExecuteWithTransientRetriesAsync(Func<Task> action)
        {
            var delaysMs = new[] { 150, 300 };
            for (var attempt = 0; ; attempt++)
            {
                try
                {
                    await action();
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
                hr == unchecked((int)0x80070188) ||
                hr == unchecked((int)0x8007016A) ||
                hr == unchecked((int)0x8007017C);
        }

        private static async Task WriteViaLocalCopyAndReplaceAsync(StorageFile target, byte[] bytes)
        {
            var tempName = "typelle-save-" + Guid.NewGuid().ToString("N") + ".tmp";
            var tempFile = await ApplicationData.Current.TemporaryFolder.CreateFileAsync(
                tempName,
                CreationCollisionOption.ReplaceExisting);
            try
            {
                await FileIO.WriteBytesAsync(tempFile, bytes);
                await VerifyWrittenLengthAsync(tempFile, bytes.Length);
                await tempFile.CopyAndReplaceAsync(target);
            }
            finally
            {
                try
                {
                    await tempFile.DeleteAsync(StorageDeleteOption.PermanentDelete);
                }
                catch (Exception ex)
                {
                    System.Diagnostics.Debug.WriteLine("Temp file cleanup failed: " + ex.Message);
                }
            }
        }

        private static async Task<IRandomAccessStream> OpenDirectWriteStreamAsync(StorageFile file)
        {
            try
            {
                // StorageOpenOptions.AllowReadersAndWriters (2) was added in SDK 15063; fall back on older builds.
                return await file.OpenAsync(FileAccessMode.ReadWrite, (StorageOpenOptions)2);
            }
            catch (Exception)
            {
                try
                {
                    return await file.OpenAsync(FileAccessMode.ReadWrite, StorageOpenOptions.AllowOnlyReaders);
                }
                catch (Exception)
                {
                    return await file.OpenAsync(FileAccessMode.ReadWrite);
                }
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

        private static Task WriteViaBrokeredHandleAsync(StorageFile file, byte[] bytes)
        {
            var handleAccess = (object)file as IStorageItemHandleAccess;
            if (handleAccess == null)
            {
                throw new NotSupportedException("IStorageItemHandleAccess is unavailable on this OS build.");
            }

            const uint HAO_WRITE = 0x120116u;
            const uint HAO_READ_ATTRIBUTES = 0x80u;
            const uint HSO_SHARE_ALL = 0x7u;
            const uint HO_NONE = 0u;

            IntPtr handle;
            var hr = handleAccess.Create(HAO_WRITE | HAO_READ_ATTRIBUTES, HSO_SHARE_ALL, HO_NONE, IntPtr.Zero, out handle);
            if (hr != 0 || handle == IntPtr.Zero || handle == new IntPtr(-1))
            {
                hr = handleAccess.Create(HAO_WRITE, HSO_SHARE_ALL, HO_NONE, IntPtr.Zero, out handle);
            }
            if (hr != 0)
            {
                throw Marshal.GetExceptionForHR(hr);
            }
            if (handle == IntPtr.Zero || handle == new IntPtr(-1))
            {
                throw new IOException("IStorageItemHandleAccess returned an invalid file handle.");
            }

            try
            {
                long ignored;
                if (!SetFilePointerEx(handle, 0, out ignored, 0))
                {
                    throw new IOException("SetFilePointerEx failed.", Marshal.GetHRForLastWin32Error());
                }
                if (!SetEndOfFile(handle))
                {
                    throw new IOException("SetEndOfFile failed.", Marshal.GetHRForLastWin32Error());
                }

                var offset = 0;
                while (offset < bytes.Length)
                {
                    var count = Math.Min(65536, bytes.Length - offset);
                    byte[] chunk;
                    if (offset == 0 && count == bytes.Length)
                    {
                        chunk = bytes;
                    }
                    else
                    {
                        chunk = new byte[count];
                        System.Buffer.BlockCopy(bytes, offset, chunk, 0, count);
                    }

                    uint written;
                    if (!WriteFile(handle, chunk, (uint)count, out written, IntPtr.Zero))
                    {
                        throw new IOException("WriteFile failed.", Marshal.GetHRForLastWin32Error());
                    }
                    if (written == 0)
                    {
                        throw new IOException("WriteFile wrote 0 bytes.");
                    }
                    offset += (int)written;
                }

                FlushFileBuffers(handle);
            }
            finally
            {
                CloseHandle(handle);
            }

            return Task.CompletedTask;
        }

        private static async Task<ulong> VerifyWrittenLengthAsync(StorageFile file, int expectedLength)
        {
            if (expectedLength <= 0) return 0UL;

            ulong size;
            try
            {
                using (var readStream = await file.OpenReadAsync())
                {
                    size = readStream.Size;
                }
            }
            catch (Exception)
            {
                var props = await file.GetBasicPropertiesAsync();
                size = props.Size;
            }

            if (size != (ulong)expectedLength)
            {
                throw new IOException(string.Format(
                    "File write verification failed: expected {0} bytes, found {1} bytes.",
                    expectedLength,
                    size));
            }

            return size;
        }

        private static string FormatFailure(string strategy, Exception ex)
        {
            return string.Format("{0}=fail(0x{1:X8}:{2})", strategy, ex.HResult, ex.GetType().Name);
        }

        private static async Task RecordDiagnosticTraceAsync(StorageFile file, int byteCount, List<string> trace)
        {
            var providerId = string.Empty;
            var attributes = string.Empty;
            var extension = string.Empty;
            try { providerId = file.Provider != null ? file.Provider.Id : string.Empty; }
            catch (Exception) { }
            try { attributes = file.Attributes.ToString(); }
            catch (Exception) { }
            try { extension = file.FileType ?? string.Empty; }
            catch (Exception) { }

            var line = string.Format(
                "{0:O} provider={1} attrs={2} ext={3} bytes={4} trace={5}",
                DateTimeOffset.UtcNow,
                string.IsNullOrEmpty(providerId) ? "(none)" : providerId,
                string.IsNullOrEmpty(attributes) ? "(none)" : attributes,
                string.IsNullOrEmpty(extension) ? "(none)" : extension,
                byteCount,
                string.Join(" | ", trace));
            await AppendDiagnosticLogAsync(line);
        }

        private static async Task AppendDiagnosticLogAsync(string line)
        {
            if (string.IsNullOrEmpty(line)) return;
            await DiagnosticLogLock.WaitAsync();
            try
            {
                var logFile = await ApplicationData.Current.LocalFolder.CreateFileAsync(
                    "save-diagnostics.log",
                    CreationCollisionOption.OpenIfExists);
                var existing = await FileIO.ReadTextAsync(logFile);
                var combined = string.IsNullOrEmpty(existing) ? line + "\r\n" : existing + line + "\r\n";
                if (combined.Length > DiagnosticLogMaxChars)
                {
                    var cut = combined.IndexOf('\n', combined.Length - DiagnosticLogMaxChars);
                    combined = cut >= 0 && cut + 1 < combined.Length
                        ? combined.Substring(cut + 1)
                        : combined.Substring(combined.Length - DiagnosticLogMaxChars);
                }
                await FileIO.WriteTextAsync(logFile, combined);
            }
            catch (Exception ex)
            {
                System.Diagnostics.Debug.WriteLine("Diagnostic log write failed: " + ex.Message);
            }
            finally
            {
                DiagnosticLogLock.Release();
            }
        }
    }
}

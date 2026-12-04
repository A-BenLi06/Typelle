using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Windows.Storage.Provider;
using MarkdownStudio.Uwp;

internal static class CachedFileWriteChecks
{
    private static void Main()
    {
        RunAsync().GetAwaiter().GetResult();
        Console.WriteLine("PASS cached file write: provider statuses, deferred completion, original write errors, and failure propagation");
    }

    private static async Task RunAsync()
    {
        var statusKinds = Enum.GetValues(typeof(FileUpdateStatus)).Cast<FileUpdateStatus>();
        Require(statusKinds.Where(CachedFileWrite.IsComplete).SequenceEqual(
            new[] { FileUpdateStatus.Complete, FileUpdateStatus.CompleteAndRenamed }), "Only complete provider outcomes can be adopted.");

        var steps = new List<string>();
        var disposition = await CachedFileWrite.WriteAsync(
            () => steps.Add("defer"),
            () => { steps.Add("write"); return Task.CompletedTask; },
            () => { steps.Add("complete"); return Task.FromResult(FileUpdateStatus.CompleteAndRenamed); });
        Require(disposition == FileUpdateStatus.CompleteAndRenamed, "Report the actual provider disposition.");
        Require(steps.SequenceEqual(new[] { "defer", "write", "complete" }), "Complete exactly once after the local write.");

        var incomplete = await CachedFileWrite.WriteAsync(
            () => { },
            () => Task.CompletedTask,
            () => Task.FromResult(FileUpdateStatus.CurrentlyUnavailable));
        Require(incomplete == FileUpdateStatus.CurrentlyUnavailable, "A provider refusal remains incomplete.");

        var writeError = new InvalidOperationException("Local write failed");
        var completionError = new InvalidOperationException("Provider completion failed");
        steps.Clear();
        await ExpectAsync(writeError, () => CachedFileWrite.WriteAsync(
            () => steps.Add("defer"),
            () => { steps.Add("write"); return Task.FromException(writeError); },
            () => { steps.Add("complete"); return Task.FromException<FileUpdateStatus>(completionError); }));
        Require(steps.SequenceEqual(new[] { "defer", "write", "complete" }), "Release deferral even when both operations fail.");

        await ExpectAsync(writeError, () => CachedFileWrite.WriteAsync(
            () => { },
            () => Task.FromException(writeError),
            () => Task.FromResult(FileUpdateStatus.Complete)));
        await ExpectAsync(completionError, () => CachedFileWrite.WriteAsync(
            () => { },
            () => Task.CompletedTask,
            () => Task.FromException<FileUpdateStatus>(completionError)));

        steps.Clear();
        await ExpectAsync(completionError, () => CachedFileWrite.WriteAsync(
            () => { steps.Add("defer"); throw completionError; },
            () => { steps.Add("write"); return Task.CompletedTask; },
            () => { steps.Add("complete"); return Task.FromResult(FileUpdateStatus.Complete); }));
        Require(steps.SequenceEqual(new[] { "defer" }), "A failed deferral cannot start a write or complete a different update.");
    }

    private static async Task ExpectAsync(Exception expected, Func<Task> operation)
    {
        try { await operation(); }
        catch (Exception error) when (ReferenceEquals(error, expected)) { return; }
        throw new InvalidOperationException("Expected the original operation failure.");
    }

    private static void Require(bool condition, string message)
    {
        if (!condition)
        {
            throw new InvalidOperationException(message);
        }
    }
}

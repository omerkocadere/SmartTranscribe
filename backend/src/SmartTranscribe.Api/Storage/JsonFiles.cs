using System.Text.Json;

namespace SmartTranscribe.Api.Storage;

/// <summary>Read and write helpers shared by the file-based stores; no database.</summary>
internal static class JsonFiles
{
    public static Task<T?> ReadAsync<T>(string path, CancellationToken ct) where T : class =>
        WithFileRetryAsync(async () =>
        {
            if (!File.Exists(path)) return null;
            await using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            return await JsonSerializer.DeserializeAsync<T>(stream, AppJson.Options, ct);
        }, ct);

    public static Task WriteAsync<T>(string path, T value, CancellationToken ct) =>
        WriteTextAsync(path, JsonSerializer.Serialize(value, AppJson.Options), ct);

    // Write-then-rename so a crash mid-write never leaves a half-written file behind.
    public static async Task WriteTextAsync(string path, string text, CancellationToken ct)
    {
        var tmp = path + ".tmp";
        await File.WriteAllTextAsync(tmp, text, ct);
        await WithFileRetryAsync(() =>
        {
            File.Move(tmp, path, overwrite: true);
            return Task.FromResult(true);
        }, ct);
    }

    /// <summary>
    /// Windows refuses to replace a file while anyone has it open, and the UI polls these files every
    /// two seconds (antivirus and the indexer open them too), so a brief lock is retried rather than failing the job.
    /// </summary>
    public static async Task<T> WithFileRetryAsync<T>(Func<Task<T>> action, CancellationToken ct)
    {
        const int attempts = 8;
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                return await action();
            }
            catch (Exception ex) when (attempt < attempts && ex is IOException or UnauthorizedAccessException)
            {
                await Task.Delay(25 * attempt, ct);
            }
        }
    }
}

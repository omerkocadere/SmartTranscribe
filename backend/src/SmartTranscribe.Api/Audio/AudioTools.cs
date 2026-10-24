using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;

namespace SmartTranscribe.Api.Audio;

/// <param name="Format">"flac" or "mp3".</param>
public sealed record ConvertedAudio(string Path, string Format, long SizeBytes);

public interface IAudioTools
{
    Task<TimeSpan> ProbeDurationAsync(string path, CancellationToken ct);
    Task<ConvertedAudio> ConvertForTranscriptionAsync(string inputPath, string outputDirectory, CancellationToken ct);
    Task ExtractSegmentAsync(string sourcePath, TimeSpan start, TimeSpan length, string outputPath, CancellationToken ct);
}

public sealed class AudioTools(long flacSizeLimitBytes = AudioTools.FlacSizeLimitBytes) : IAudioTools
{
    // Azure accepts up to 250 MB per request; keep a margin.
    public const long FlacSizeLimitBytes = 240L * 1024 * 1024;

    public AudioTools() : this(FlacSizeLimitBytes) { }

    public async Task<TimeSpan> ProbeDurationAsync(string path, CancellationToken ct)
    {
        var output = await RunAsync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path], ct);
        if (!double.TryParse(output.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var seconds) || seconds <= 0)
            throw new AudioProcessingException($"ffprobe returned no duration for '{Path.GetFileName(path)}'.");
        return TimeSpan.FromSeconds(seconds);
    }

    public async Task<ConvertedAudio> ConvertForTranscriptionAsync(string inputPath, string outputDirectory, CancellationToken ct)
    {
        // The source is already lossy (phone recorders write AAC), so FLAC avoids a second lossy pass.
        var flac = Path.Combine(outputDirectory, "audio.flac");
        await RunAsync("ffmpeg", [.. Common(inputPath), "-c:a", "flac", "-compression_level", "8", flac], ct);
        var flacSize = new FileInfo(flac).Length;
        if (flacSize <= flacSizeLimitBytes)
            return new ConvertedAudio(flac, "flac", flacSize);

        var mp3 = Path.Combine(outputDirectory, "audio.mp3");
        await RunAsync("ffmpeg", [.. Common(inputPath), "-c:a", "libmp3lame", "-b:a", "96k", mp3], ct);
        File.Delete(flac);
        return new ConvertedAudio(mp3, "mp3", new FileInfo(mp3).Length);
    }

    // Re-encoded rather than stream-copied: a copied FLAC keeps the source's total length in its header,
    // so the part would claim to be as long as the whole recording.
    public Task ExtractSegmentAsync(string sourcePath, TimeSpan start, TimeSpan length, string outputPath, CancellationToken ct) =>
        RunAsync("ffmpeg", [
            "-hide_banner", "-loglevel", "error", "-y", "-ss", Seconds(start), "-t", Seconds(length), "-i", sourcePath,
            .. Path.GetExtension(outputPath).Equals(".mp3", StringComparison.OrdinalIgnoreCase)
                ? new[] { "-c:a", "libmp3lame", "-b:a", "96k" }
                : ["-c:a", "flac", "-compression_level", "8"],
            outputPath,
        ], ct);

    private static string[] Common(string inputPath) =>
        ["-hide_banner", "-loglevel", "error", "-y", "-i", inputPath, "-vn", "-ac", "1", "-ar", "16000"];

    private static string Seconds(TimeSpan t) => t.TotalSeconds.ToString("0.###", CultureInfo.InvariantCulture);

    private static async Task<string> RunAsync(string exe, IReadOnlyList<string> args, CancellationToken ct)
    {
        // ArgumentList quotes each argument, so spaces and Turkish characters in paths survive intact.
        var psi = new ProcessStartInfo(exe)
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        foreach (var arg in args) psi.ArgumentList.Add(arg);

        Process process;
        try
        {
            process = Process.Start(psi) ?? throw new AudioProcessingException($"{exe} could not be started.");
        }
        catch (Win32Exception ex)
        {
            throw new AudioProcessingException($"{exe} was not found. Install ffmpeg and make sure it is on PATH.", ex);
        }

        using (process)
        {
            var stdout = process.StandardOutput.ReadToEndAsync(ct);
            var stderr = process.StandardError.ReadToEndAsync(ct);
            try
            {
                await process.WaitForExitAsync(ct);
            }
            catch (OperationCanceledException)
            {
                process.Kill(entireProcessTree: true);
                throw;
            }

            if (process.ExitCode != 0)
            {
                var error = (await stderr).Trim();
                throw new AudioProcessingException($"{exe} failed ({process.ExitCode}): {error[Math.Max(0, error.Length - 500)..]}");
            }
            return await stdout;
        }
    }
}

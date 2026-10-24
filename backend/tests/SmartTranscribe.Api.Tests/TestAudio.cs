using System.Diagnostics;
using System.Globalization;

namespace SmartTranscribe.Api.Tests;

/// <summary>Generates real audio fixtures with ffmpeg so audio tests exercise the real tools.</summary>
public static class TestAudio
{
    public static async Task<string> CreateSineAsync(string dir, string fileName, TimeSpan duration, string codecArgs = "-c:a aac")
    {
        var path = Path.Combine(dir, fileName);
        var seconds = duration.TotalSeconds.ToString(CultureInfo.InvariantCulture);
        await RunAsync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", $"sine=frequency=440:duration={seconds}", .. codecArgs.Split(' '), path]);
        return path;
    }

    public static async Task<byte[]> BytesAsync(TimeSpan duration)
    {
        var dir = Directory.CreateTempSubdirectory("st-audio-");
        try { return await File.ReadAllBytesAsync(await CreateSineAsync(dir.FullName, "a.m4a", duration)); }
        finally { dir.Delete(true); }
    }

    public static async Task<(int SampleRate, int Channels)> ProbeStreamAsync(string path)
    {
        var output = await RunAsync("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate,channels", "-of", "csv=p=0", path]);
        var parts = output.Trim().Split(',');
        return (int.Parse(parts[0], CultureInfo.InvariantCulture), int.Parse(parts[1], CultureInfo.InvariantCulture));
    }

    private static async Task<string> RunAsync(string exe, IEnumerable<string> args)
    {
        var psi = new ProcessStartInfo(exe) { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        foreach (var a in args) psi.ArgumentList.Add(a);
        using var p = Process.Start(psi)!;
        var stdout = p.StandardOutput.ReadToEndAsync();
        var stderr = p.StandardError.ReadToEndAsync();
        await p.WaitForExitAsync();
        if (p.ExitCode != 0) throw new InvalidOperationException($"{exe} failed: {await stderr}");
        return await stdout;
    }
}

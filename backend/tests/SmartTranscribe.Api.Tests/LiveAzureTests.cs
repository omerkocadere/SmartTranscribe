using DotNetEnv;

namespace SmartTranscribe.Api.Tests;

/// <summary>
/// Opt-in check against the real Azure endpoint. Runs only when the API's .env has a key and
/// SMARTTRANSCRIBE_LIVE_AUDIO points at a recording; costs real (tiny) money.
/// </summary>
public sealed class LiveAzureTests(ITestOutputHelper output)
{
    [Fact]
    public async Task Sample_recording_returns_turkish_phrases_with_speakers()
    {
        var audio = Environment.GetEnvironmentVariable("SMARTTRANSCRIBE_LIVE_AUDIO");
        var envFile = FindApiEnvFile();
        if (string.IsNullOrWhiteSpace(audio) || envFile is null)
            Assert.Skip("Set SMARTTRANSCRIBE_LIVE_AUDIO and create the API .env to run the live Azure check.");

        var values = Env.NoEnvVars().Load(envFile).ToDictionary(kv => kv.Key, kv => kv.Value);
        var azure = new AzureSpeechOptions { Endpoint = values["Azure__Speech__Endpoint"], Key = values["Azure__Speech__Key"] };
        var client = new AzureTranscriptionClient(
            new HttpClient { Timeout = TimeSpan.FromMinutes(30) },
            Microsoft.Extensions.Options.Options.Create(azure),
            Microsoft.Extensions.Options.Options.Create(new TranscriptionOptions()));

        var dir = Directory.CreateTempSubdirectory("st-live-");
        try
        {
            var ct = TestContext.Current.CancellationToken;
            var tools = new AudioTools();
            var duration = await tools.ProbeDurationAsync(audio, ct);
            var converted = await tools.ConvertForTranscriptionAsync(audio, dir.FullName, ct);

            var started = DateTime.UtcNow;
            var (result, raw) = await client.TranscribeAsync(converted.Path, new(true, TranscribeStyle.Clean, [], null), ct);
            var elapsed = DateTime.UtcNow - started;

            var rawPath = Path.Combine(Path.GetTempPath(), $"smarttranscribe-live-{DateTime.Now:yyyyMMdd-HHmmss}.json");
            await File.WriteAllTextAsync(rawPath, raw, ct);

            var speakers = result.Phrases.Where(p => p.Speaker is not null).Select(p => p.Speaker).Distinct().ToList();
            output.WriteLine($"Duration {duration:hh\\:mm\\:ss}, {converted.Format} {converted.SizeBytes / 1024} KB, Azure took {elapsed.TotalSeconds:0.0}s");
            output.WriteLine($"Phrases {result.Phrases.Count}, speakers [{string.Join(", ", speakers)}], raw → {rawPath}");
            foreach (var p in result.Phrases.Take(10))
                output.WriteLine($"[{TimeSpan.FromMilliseconds(p.OffsetMilliseconds):hh\\:mm\\:ss}] S{p.Speaker}: {p.Text}");

            Assert.NotEmpty(result.Phrases);
            Assert.Contains(result.Phrases, p => p.Speaker is not null);
        }
        finally
        {
            dir.Delete(true);
        }
    }

    private static string? FindApiEnvFile()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, "backend", "src", "SmartTranscribe.Api", ".env");
            if (File.Exists(candidate)) return candidate;
        }
        return null;
    }
}

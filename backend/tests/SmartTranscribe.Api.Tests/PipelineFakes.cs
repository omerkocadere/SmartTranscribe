namespace SmartTranscribe.Api.Tests;

/// <summary>Audio tools that skip ffmpeg: duration comes from the test, outputs are tiny placeholder files.</summary>
public sealed class FakeAudioTools : IAudioTools
{
    public TimeSpan Duration { get; set; } = TimeSpan.FromMinutes(6);
    public bool ThrowOnProbe { get; set; }
    public Action? OnConvert { get; set; }
    public List<(TimeSpan Start, TimeSpan Length)> Extracted { get; } = [];

    public Task<TimeSpan> ProbeDurationAsync(string path, CancellationToken ct) =>
        ThrowOnProbe ? throw new AudioProcessingException("not audio") : Task.FromResult(Duration);

    public async Task<ConvertedAudio> ConvertForTranscriptionAsync(string inputPath, string outputDirectory, CancellationToken ct)
    {
        OnConvert?.Invoke();
        var path = Path.Combine(outputDirectory, "audio.flac");
        await File.WriteAllBytesAsync(path, [1, 2, 3], ct);
        return new ConvertedAudio(path, "flac", 3);
    }

    public async Task ExtractSegmentAsync(string sourcePath, TimeSpan start, TimeSpan length, string outputPath, CancellationToken ct)
    {
        Extracted.Add((start, length));
        await File.WriteAllBytesAsync(outputPath, [1], ct);
    }
}

/// <summary>Programmable transcription client that counts calls.</summary>
public sealed class FakeTranscriber : ITranscriptionClient
{
    private string response = Raw(("Merhaba.", 0), ("Selam.", 1));
    private Exception? alwaysThrow;
    private (int Call, Exception Error)? throwOn;

    public int Calls { get; private set; }
    public List<string> AudioPaths { get; } = [];

    public void Returns(string raw) => response = raw;
    public void Throws(Exception ex) => alwaysThrow = ex;
    public void ThrowOnCall(int call, Exception ex) => throwOn = (call, ex);

    public void Reset()
    {
        Calls = 0;
        alwaysThrow = null;
        throwOn = null;
        AudioPaths.Clear();
    }

    public Task<(AzureTranscribeResult Result, string RawJson)> TranscribeAsync(string audioPath, TranscriptionSettings settings, CancellationToken ct)
    {
        Calls++;
        AudioPaths.Add(audioPath);
        if (alwaysThrow is not null) throw alwaysThrow;
        if (throwOn is { } t && t.Call == Calls) throw t.Error;
        return Task.FromResult((AzureResponseParser.Parse(response), response));
    }

    public static string Raw(params (string Text, int Speaker)[] lines) => JsonSerializer.Serialize(new
    {
        durationMilliseconds = lines.Length * 3000L,
        phrases = lines.Select((l, i) => new { offsetMilliseconds = i * 3000L, durationMilliseconds = 2500L, text = l.Text, speaker = l.Speaker }),
    });
}

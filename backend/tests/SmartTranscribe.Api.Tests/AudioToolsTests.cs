namespace SmartTranscribe.Api.Tests;

public sealed class AudioToolsTests : IDisposable
{
    private readonly string dir = Directory.CreateTempSubdirectory("st-tools-").FullName;
    private readonly AudioTools tools = new();
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public void Dispose() => Directory.Delete(dir, true);

    [Fact]
    public async Task ProbeDuration_returns_length_of_m4a()
    {
        var f = await TestAudio.CreateSineAsync(dir, "a.m4a", TimeSpan.FromSeconds(3));
        var d = await tools.ProbeDurationAsync(f, Ct);
        Assert.InRange(d.TotalSeconds, 2.9, 3.2);
    }

    [Fact]
    public async Task ProbeDuration_throws_AudioProcessingException_for_non_audio()
    {
        var f = Path.Combine(dir, "fake.m4a");
        await File.WriteAllTextAsync(f, "%PDF-1.7 not audio", Ct);
        await Assert.ThrowsAsync<AudioProcessingException>(() => tools.ProbeDurationAsync(f, Ct));
    }

    [Fact]
    public async Task Convert_produces_16khz_mono_flac()
    {
        var f = await TestAudio.CreateSineAsync(dir, "a.m4a", TimeSpan.FromSeconds(3));
        var c = await tools.ConvertForTranscriptionAsync(f, dir, Ct);
        Assert.Equal("flac", c.Format);
        Assert.Equal(Path.Combine(dir, "audio.flac"), c.Path);
        Assert.Equal(new FileInfo(c.Path).Length, c.SizeBytes);
        var (rate, channels) = await TestAudio.ProbeStreamAsync(c.Path);
        Assert.Equal(16000, rate);
        Assert.Equal(1, channels);
    }

    [Fact]
    public async Task Convert_falls_back_to_mp3_when_flac_exceeds_limit()
    {
        var small = new AudioTools(flacSizeLimitBytes: 1);
        var f = await TestAudio.CreateSineAsync(dir, "a.m4a", TimeSpan.FromSeconds(3));
        var c = await small.ConvertForTranscriptionAsync(f, dir, Ct);
        Assert.Equal("mp3", c.Format);
        Assert.Equal(Path.Combine(dir, "audio.mp3"), c.Path);
        Assert.False(File.Exists(Path.Combine(dir, "audio.flac")));
    }

    [Fact]
    public async Task Convert_handles_path_with_spaces_and_turkish_chars()
    {
        var sub = Directory.CreateDirectory(Path.Combine(dir, "Ünal Bey görüşme")).FullName;
        var f = await TestAudio.CreateSineAsync(sub, "Eli 3 şçğ.m4a", TimeSpan.FromSeconds(2));
        var c = await tools.ConvertForTranscriptionAsync(f, sub, Ct);
        Assert.True(File.Exists(c.Path));
    }

    [Fact]
    public async Task ExtractSegment_cuts_requested_window()
    {
        var f = await TestAudio.CreateSineAsync(dir, "a.m4a", TimeSpan.FromSeconds(10));
        var c = await tools.ConvertForTranscriptionAsync(f, dir, Ct);
        var part = Path.Combine(dir, "part.flac");
        await tools.ExtractSegmentAsync(c.Path, TimeSpan.FromSeconds(4), TimeSpan.FromSeconds(3), part, Ct);
        Assert.InRange((await tools.ProbeDurationAsync(part, Ct)).TotalSeconds, 2.8, 3.2);
    }
}

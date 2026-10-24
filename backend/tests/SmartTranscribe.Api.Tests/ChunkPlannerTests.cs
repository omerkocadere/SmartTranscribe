namespace SmartTranscribe.Api.Tests;

public class ChunkPlannerTests
{
    private static TranscriptionSettings S(bool diar = true, int? chunk = null) => new(diar, TranscribeStyle.Clean, [], chunk);
    private static TranscriptionOptions O(int? diarChunk = null) => new() { DiarizationChunkMinutes = diarChunk };

    [Fact]
    public void Short_recording_is_single_part()
    {
        var p = ChunkPlanner.Plan(TimeSpan.FromMinutes(5.5), S(), O());
        Assert.Single(p.Chunks);
        Assert.Equal("single", p.Signature);
        Assert.Equal(new ChunkSpan(1, TimeSpan.Zero, TimeSpan.FromMinutes(5.5)), p.Chunks[0]);
    }

    [Fact]
    public void Exactly_119_minutes_is_single_part()
        => Assert.Single(ChunkPlanner.Plan(TimeSpan.FromMinutes(119), S(), O()).Chunks);

    [Fact]
    public void Just_over_119_minutes_splits_into_two_equal_parts()
    {
        var d = TimeSpan.FromMinutes(119) + TimeSpan.FromSeconds(1);
        var p = ChunkPlanner.Plan(d, S(), O());
        Assert.Equal(2, p.Chunks.Count);
        Assert.Equal("eq2", p.Signature);
        Assert.Equal(d, p.Chunks[0].Length + p.Chunks[1].Length);
        Assert.Equal(p.Chunks[0].Length, p.Chunks[1].Start);
    }

    [Fact]
    public void Four_hours_splits_into_three_parts_under_115_minutes()
    {
        var p = ChunkPlanner.Plan(TimeSpan.FromMinutes(240), S(), O());
        Assert.Equal(3, p.Chunks.Count);
        Assert.All(p.Chunks, c => Assert.True(c.Length < TimeSpan.FromMinutes(115)));
    }

    [Fact]
    public void Chunked_retry_uses_fixed_30_minute_parts()
    {
        var p = ChunkPlanner.Plan(TimeSpan.FromMinutes(65), S(chunk: 30), O());
        Assert.Equal([30d, 30d, 5d], p.Chunks.Select(c => c.Length.TotalMinutes));
        Assert.Equal([1, 2, 3], p.Chunks.Select(c => c.Index));
        Assert.Equal("fixed30", p.Signature);
    }

    [Fact]
    public void Diarization_chunk_setting_applies_only_at_or_above_threshold()
    {
        Assert.Single(ChunkPlanner.Plan(TimeSpan.FromMinutes(25), S(), O(30)).Chunks);
        Assert.Equal(2, ChunkPlanner.Plan(TimeSpan.FromMinutes(31), S(), O(30)).Chunks.Count);
    }

    [Fact]
    public void Diarization_chunk_setting_is_ignored_without_diarization()
        => Assert.Single(ChunkPlanner.Plan(TimeSpan.FromMinutes(90), S(diar: false), O(30)).Chunks);
}

using SmartTranscribe.Api.Options;
using SmartTranscribe.Api.Transcripts;

namespace SmartTranscribe.Api.Audio;

/// <param name="Index">1-based part number.</param>
public sealed record ChunkSpan(int Index, TimeSpan Start, TimeSpan Length);

/// <param name="Signature">Identifies the split so stored parts from a different split are never reused.</param>
public sealed record ChunkPlan(IReadOnlyList<ChunkSpan> Chunks, string Signature);

public static class ChunkPlanner
{
    // Azure rejects audio of 2 hours or longer; stay clear of the edge.
    public static readonly TimeSpan MaxSinglePart = TimeSpan.FromMinutes(119);
    public static readonly TimeSpan MaxSplitPart = TimeSpan.FromMinutes(115);

    public static ChunkPlan Plan(TimeSpan duration, TranscriptionSettings settings, TranscriptionOptions options)
    {
        var chunkMinutes = settings.ChunkMinutes
            ?? (settings.Diarization && options.DiarizationChunkMinutes is int m && duration >= TimeSpan.FromMinutes(m) ? m : null);

        if (chunkMinutes is int minutes)
            return new ChunkPlan(Fixed(duration, TimeSpan.FromMinutes(minutes)), $"fixed{minutes}");

        if (duration > MaxSinglePart)
        {
            var count = (int)Math.Ceiling(duration / MaxSplitPart);
            return new ChunkPlan(Equal(duration, count), $"eq{count}");
        }

        return new ChunkPlan([new ChunkSpan(1, TimeSpan.Zero, duration)], "single");
    }

    private static List<ChunkSpan> Fixed(TimeSpan duration, TimeSpan size)
    {
        var chunks = new List<ChunkSpan>();
        for (var start = TimeSpan.Zero; start < duration; start += size)
            chunks.Add(new ChunkSpan(chunks.Count + 1, start, size < duration - start ? size : duration - start));
        return chunks;
    }

    private static List<ChunkSpan> Equal(TimeSpan duration, int count)
    {
        var size = TimeSpan.FromTicks(duration.Ticks / count);
        var chunks = new List<ChunkSpan>(count);
        for (var i = 0; i < count; i++)
        {
            var start = size * i;
            // The last part absorbs the rounding remainder so the parts always add up to the whole recording.
            chunks.Add(new ChunkSpan(i + 1, start, i == count - 1 ? duration - start : size));
        }
        return chunks;
    }
}

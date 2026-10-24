namespace SmartTranscribe.Api.Transcripts;

public enum TranscribeStyle { Clean, Verbatim }

/// <param name="ChunkMinutes">Forces fixed-length parts (used by the "30-minute parts" retry); null lets the planner decide.</param>
public sealed record TranscriptionSettings(bool Diarization, TranscribeStyle Style, IReadOnlyList<string> Phrases, int? ChunkMinutes);

public enum FailureKind { DiarizationFailed, Transient, Auth, Permanent, Conversion, NotConfigured }

public enum JobStatus { Queued, Converting, Transcribing, Ready, Failed }

public enum RetryMode { Same, Chunked, NoDiarization }

public sealed record TranscriptBlock(string Id, long StartMs, long EndMs, string SpeakerKey, string Text);

/// <param name="Code">"singleSpeaker", "splitIntoParts" or "noSpeech".</param>
public sealed record TranscriptWarning(string Code, string Message);

public sealed record TranscriptDocument(
    IReadOnlyList<TranscriptBlock> Blocks,
    IReadOnlyDictionary<string, string> Speakers,
    IReadOnlyList<TranscriptWarning> Warnings);

public sealed record TranscriptMeta
{
    public required Guid Id { get; init; }
    /// <summary>Original file name without extension; used as title and export file name.</summary>
    public required string Name { get; init; }
    public required string OriginalFileName { get; init; }
    public required DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset UpdatedAt { get; init; }
    public required JobStatus Status { get; init; }
    public FailureKind? FailureKind { get; init; }
    public string? ErrorMessage { get; init; }
    public required TranscriptionSettings Settings { get; init; }
    public double? DurationSeconds { get; init; }
    public decimal? EstimatedCostUsd { get; init; }
    /// <summary>Converted audio kept for playback ("audio.flac" or "audio.mp3").</summary>
    public string? AudioFileName { get; init; }
    /// <summary>The raw upload, present only until conversion succeeds.</summary>
    public string? UploadFileName { get; init; }
    public string? ChunkPlanSignature { get; init; }
    public int PartsTotal { get; init; }
    public int PartsDone { get; init; }
}

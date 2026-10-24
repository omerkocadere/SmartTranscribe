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

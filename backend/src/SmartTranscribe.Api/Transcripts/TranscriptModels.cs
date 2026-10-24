namespace SmartTranscribe.Api.Transcripts;

public enum TranscribeStyle { Clean, Verbatim }

/// <param name="ChunkMinutes">Forces fixed-length parts (used by the "30-minute parts" retry); null lets the planner decide.</param>
public sealed record TranscriptionSettings(bool Diarization, TranscribeStyle Style, IReadOnlyList<string> Phrases, int? ChunkMinutes);

public enum FailureKind { DiarizationFailed, Transient, Auth, Permanent, Conversion, NotConfigured }

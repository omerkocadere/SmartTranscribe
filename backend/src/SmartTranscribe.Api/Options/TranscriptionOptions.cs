namespace SmartTranscribe.Api.Options;

public sealed class TranscriptionOptions
{
    public const string Section = "Transcription";

    public decimal PricePerAudioHourUsd { get; set; } = 0.10m;

    /// <summary>When set, diarized recordings at or above this length are sent in fixed parts of this many minutes.</summary>
    public int? DiarizationChunkMinutes { get; set; }

    public TimeSpan RetryBaseDelay { get; set; } = TimeSpan.FromSeconds(2);
}

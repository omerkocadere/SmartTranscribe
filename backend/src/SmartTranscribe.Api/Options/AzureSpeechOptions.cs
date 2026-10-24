namespace SmartTranscribe.Api.Options;

public sealed class AzureSpeechOptions
{
    public const string Section = "Azure:Speech";

    public string? Endpoint { get; set; }
    public string? Key { get; set; }
    public int TimeoutMinutes { get; set; } = 30;
    public bool UseFake { get; set; }

    public bool IsConfigured => UseFake || (!string.IsNullOrWhiteSpace(Endpoint) && !string.IsNullOrWhiteSpace(Key));
}

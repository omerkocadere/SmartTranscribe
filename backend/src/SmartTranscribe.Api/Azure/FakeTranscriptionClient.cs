using System.Text.Json;
using SmartTranscribe.Api.Transcripts;

namespace SmartTranscribe.Api.Azure;

/// <summary>Canned two-speaker Turkish response for UI work and end-to-end checks without Azure (Azure:Speech:UseFake=true).</summary>
public sealed class FakeTranscriptionClient : ITranscriptionClient
{
    private static readonly (int Speaker, string Text)[] Lines =
    [
        (1, "Merhaba Ünal Bey, ben Eli."),
        (2, "Merhaba Eli, buyurun dinliyorum."),
        (1, "Dün konuştuğumuz teklif için aradım."),
        (1, "Rakamları güncelledim, size e-posta ile gönderdim."),
        (2, "Tamam, akşam bakıp dönüş yaparım."),
        (1, "Teşekkürler, iyi günler."),
    ];

    public async Task<(AzureTranscribeResult Result, string RawJson)> TranscribeAsync(string audioPath, TranscriptionSettings settings, CancellationToken ct)
    {
        await Task.Delay(TimeSpan.FromSeconds(1.5), ct);
        var phrases = Lines
            .Select((line, i) => new { offsetMilliseconds = i * 3000L, durationMilliseconds = 2500L, text = line.Text, speaker = settings.Diarization ? line.Speaker : (int?)null, confidence = 0.95 })
            .ToList();
        var raw = JsonSerializer.Serialize(new { durationMilliseconds = Lines.Length * 3000L, phrases });
        return (AzureResponseParser.Parse(raw), raw);
    }
}

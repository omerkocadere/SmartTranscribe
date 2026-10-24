using System.Text.Json;

namespace SmartTranscribe.Api.Azure;

public sealed record AzurePhrase(long OffsetMilliseconds, long DurationMilliseconds, string Text, int? Speaker, double? Confidence);

public sealed record AzureTranscribeResult(long DurationMilliseconds, IReadOnlyList<AzurePhrase> Phrases);

public static class AzureResponseParser
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>Parses a transcribe response; also used to re-read responses stored on disk.</summary>
    public static AzureTranscribeResult Parse(string json)
    {
        var dto = JsonSerializer.Deserialize<ResponseDto>(json, Json) ?? throw new JsonException("Empty transcribe response.");
        var phrases = (dto.Phrases ?? [])
            .Select(p => new AzurePhrase(p.OffsetMilliseconds, p.DurationMilliseconds, p.Text ?? "", p.Speaker, p.Confidence))
            .ToList();
        return new AzureTranscribeResult(dto.DurationMilliseconds, phrases);
    }

    private sealed record ResponseDto(long DurationMilliseconds, List<PhraseDto>? Phrases);

    private sealed record PhraseDto(long OffsetMilliseconds, long DurationMilliseconds, string? Text, int? Speaker, double? Confidence);
}

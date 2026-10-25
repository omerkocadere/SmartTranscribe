using SmartTranscribe.Api.Azure;

namespace SmartTranscribe.Api.Transcripts;

/// <param name="PartIndex">1-based part number.</param>
/// <param name="OffsetMs">Where the part starts in the full recording.</param>
public sealed record PartResult(int PartIndex, long OffsetMs, AzureTranscribeResult Result);

public static class TranscriptBuilder
{
    public const long MergeGapMs = 2000;

    public static TranscriptDocument Build(IReadOnlyList<PartResult> parts, bool diarization)
    {
        var multiPart = parts.Count > 1;
        var speakers = new Dictionary<string, string>();
        var phrases = new List<(long Start, long End, string Key, string Text)>();
        var mostSpeakersInAPart = 0;

        foreach (var part in parts)
        {
            // Azure numbers speakers per request in no particular order; number them by first appearance instead.
            var numbers = new Dictionary<int, int>();
            foreach (var phrase in part.Result.Phrases)
            {
                var text = phrase.Text.Trim();
                if (text.Length == 0) continue;

                var azureSpeaker = phrase.Speaker ?? -1;
                if (!numbers.TryGetValue(azureSpeaker, out var number))
                    numbers[azureSpeaker] = number = numbers.Count + 1;

                var key = multiPart ? $"P{part.PartIndex}-S{number}" : $"S{number}";
                speakers.TryAdd(key, multiPart ? $"P{part.PartIndex}-Konuşmacı {number}" : $"Konuşmacı {number}");

                var start = part.OffsetMs + phrase.OffsetMilliseconds;
                phrases.Add((start, start + phrase.DurationMilliseconds, key, text));
            }
            mostSpeakersInAPart = Math.Max(mostSpeakersInAPart, numbers.Count);
        }

        var blocks = new List<TranscriptBlock>();
        foreach (var (start, end, key, text) in phrases.OrderBy(p => p.Start))
        {
            if (blocks.Count > 0 && blocks[^1] is var last && last.SpeakerKey == key && start - last.EndMs < MergeGapMs)
                blocks[^1] = last with { EndMs = Math.Max(last.EndMs, end), Text = $"{last.Text} {text}" };
            else
                blocks.Add(new TranscriptBlock($"b{blocks.Count + 1:D5}", start, end, key, text));
        }

        var warnings = new List<TranscriptWarning>();
        if (blocks.Count == 0)
            warnings.Add(new("noSpeech", "Kayıtta konuşma bulunamadı."));
        // Every part hearing a single voice is the clearest sign diarization silently failed.
        else if (diarization && mostSpeakersInAPart == 1)
            warnings.Add(new("singleSpeaker", "Kayıtta tek konuşmacı bulundu; birden fazla kişi konuştuysa kişi ayrımı başarısız olmuş olabilir."));
        if (multiPart)
            warnings.Add(new("splitIntoParts", $"Kayıt {parts.Count} parçaya bölündü; parçalar arasında konuşmacı numaraları eşleşmeyebilir."));

        return new TranscriptDocument(blocks, speakers, warnings);
    }
}

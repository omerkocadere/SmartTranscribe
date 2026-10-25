namespace SmartTranscribe.Api.Tests;

public class TranscriptBuilderTests
{
    private static AzurePhrase P(long off, long dur, string text, int? spk) => new(off, dur, text, spk, 0.9);
    private static PartResult Part(int i, long offset, params AzurePhrase[] ps) => new(i, offset, new AzureTranscribeResult(0, ps));

    [Fact]
    public void Maps_speakers_by_first_appearance_and_merges_close_phrases()
    {
        var doc = TranscriptBuilder.Build([Part(1, 0, P(0, 1000, "Merhaba.", 3), P(1500, 1000, "Nasılsın?", 3), P(3000, 1000, "İyiyim.", 0))], true);
        Assert.Equal(2, doc.Blocks.Count);
        Assert.Equal(new TranscriptBlock("b00001", 0, 2500, "S1", "Merhaba. Nasılsın?"), doc.Blocks[0]);
        Assert.Equal(new TranscriptBlock("b00002", 3000, 4000, "S2", "İyiyim."), doc.Blocks[1]);
        Assert.Equal("Konuşmacı 1", doc.Speakers["S1"]);
        Assert.Equal("Konuşmacı 2", doc.Speakers["S2"]);
        Assert.Empty(doc.Warnings);
    }

    [Fact]
    public void Gap_of_2_seconds_or_more_starts_new_block()
    {
        var doc = TranscriptBuilder.Build([Part(1, 0, P(0, 1000, "A.", 1), P(3000, 500, "B.", 1))], true);
        Assert.Equal(2, doc.Blocks.Count);
    }

    [Fact]
    public void Blank_phrases_are_skipped()
    {
        var doc = TranscriptBuilder.Build([Part(1, 0, P(0, 1000, "  ", 1), P(1000, 1000, "Metin.", 2), P(2000, 500, "Diğer.", 1))], true);
        Assert.Equal(["S1", "S2"], doc.Blocks.Select(b => b.SpeakerKey));
        Assert.Equal("Metin.", doc.Blocks[0].Text);
    }

    [Fact]
    public void Single_speaker_with_diarization_adds_warning()
    {
        var doc = TranscriptBuilder.Build([Part(1, 0, P(0, 1000, "Tek kişi.", 1))], true);
        var warning = Assert.Single(doc.Warnings);
        Assert.Equal("singleSpeaker", warning.Code);
        Assert.Equal("Kayıtta tek konuşmacı bulundu; birden fazla kişi konuştuysa kişi ayrımı başarısız olmuş olabilir.", warning.Message);
    }

    [Fact]
    public void Single_speaker_without_diarization_has_no_warning()
    {
        var doc = TranscriptBuilder.Build([Part(1, 0, P(0, 1000, "Metin.", null))], false);
        Assert.Empty(doc.Warnings);
        Assert.Equal("S1", doc.Blocks[0].SpeakerKey);
    }

    [Fact]
    public void Multi_part_shifts_offsets_prefixes_speakers_and_warns()
    {
        var doc = TranscriptBuilder.Build(
            [Part(1, 0, P(0, 1000, "Bir.", 1), P(5000, 1000, "İki.", 2)), Part(2, 1_800_000, P(1000, 1000, "Üç.", 1))], true);
        Assert.Equal(1_801_000, doc.Blocks[2].StartMs);
        Assert.Equal("P1-S1", doc.Blocks[0].SpeakerKey);
        Assert.Equal("P2-S1", doc.Blocks[2].SpeakerKey);
        Assert.Equal("P2-Konuşmacı 1", doc.Speakers["P2-S1"]);
        Assert.Equal(
            "Kayıt 2 parçaya bölündü; parçalar arasında konuşmacı numaraları eşleşmeyebilir.",
            doc.Warnings.Single(w => w.Code == "splitIntoParts").Message);
    }

    [Fact]
    public void Multi_part_where_every_part_found_one_speaker_warns()
    {
        var doc = TranscriptBuilder.Build([Part(1, 0, P(0, 1000, "Bir.", 0)), Part(2, 1_800_000, P(0, 1000, "İki.", 0))], true);
        Assert.Contains(doc.Warnings, w => w.Code == "singleSpeaker");
        Assert.Contains(doc.Warnings, w => w.Code == "splitIntoParts");
    }

    [Fact]
    public void Zero_phrases_yields_empty_blocks_and_noSpeech_warning()
    {
        var doc = TranscriptBuilder.Build([Part(1, 0)], true);
        Assert.Empty(doc.Blocks);
        var warning = Assert.Single(doc.Warnings);
        Assert.Equal(("noSpeech", "Kayıtta konuşma bulunamadı."), (warning.Code, warning.Message));
    }
}

using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;

namespace SmartTranscribe.Api.Tests;

public class TimeFormatTests
{
    [Theory]
    [InlineData(0, "00:00:00")]
    [InlineData(192_450, "00:03:12")]
    [InlineData(7_265_000, "02:01:05")]
    public void Clock(long ms, string expected) => Assert.Equal(expected, TimeFormat.Clock(ms));

    [Fact]
    public void Srt_time_has_milliseconds() => Assert.Equal("00:03:12,450", TimeFormat.Srt(192_450));
}

public class TranscriptExportersTests
{
    private static readonly TranscriptDocument Doc = new(
        [new("b00001", 192_450, 195_000, "S1", "Merhaba."), new("b00002", 196_000, 198_500, "S2", "Buyurun.")],
        new Dictionary<string, string> { ["S1"] = "Ünal Bey", ["S2"] = "Eli" },
        []);

    private static readonly TranscriptMeta Meta = new()
    {
        Id = Guid.NewGuid(),
        Name = "Eli 3",
        OriginalFileName = "Eli 3.m4a",
        CreatedAt = new DateTimeOffset(2026, 10, 22, 11, 6, 0, TimeSpan.FromHours(3)),
        Status = JobStatus.Ready,
        Settings = new(true, TranscribeStyle.Clean, [], null),
        DurationSeconds = 334.4,
    };

    [Fact]
    public void Txt_format()
        => Assert.Equal("[00:03:12] Ünal Bey: Merhaba.\r\n\r\n[00:03:16] Eli: Buyurun.\r\n", TranscriptExporters.ToTxt(Doc));

    [Fact]
    public void Srt_format()
        => Assert.Equal(
            "1\r\n00:03:12,450 --> 00:03:15,000\r\nÜnal Bey: Merhaba.\r\n\r\n2\r\n00:03:16,000 --> 00:03:18,500\r\nEli: Buyurun.\r\n",
            TranscriptExporters.ToSrt(Doc));

    [Fact]
    public void Srt_flattens_line_breaks_so_cues_stay_valid()
    {
        var doc = Doc with { Blocks = [new("b00001", 0, 1000, "S1", "Bir\r\n\r\niki\nüç")] };
        Assert.Equal("1\r\n00:00:00,000 --> 00:00:01,000\r\nÜnal Bey: Bir iki üç\r\n", TranscriptExporters.ToSrt(doc));
    }

    [Fact]
    public void Docx_contains_title_info_bold_speaker_and_text()
    {
        using var ms = new MemoryStream(TranscriptExporters.ToDocx(Meta, Doc));
        using var word = WordprocessingDocument.Open(ms, false);
        var body = word.MainDocumentPart!.Document!.Body!;
        Assert.Contains(body.Descendants<Run>(), r => r.InnerText == "Ünal Bey:" && r.RunProperties?.Bold != null);
        Assert.Contains("Merhaba.", body.InnerText);
        Assert.Contains("Eli 3", body.Descendants<Paragraph>().First().InnerText);
        Assert.Contains("Süre: 00:05:34", body.InnerText);
    }
}

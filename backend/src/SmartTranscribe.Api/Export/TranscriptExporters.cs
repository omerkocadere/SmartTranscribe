using System.Text;
using System.Text.RegularExpressions;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using SmartTranscribe.Api.Transcripts;

namespace SmartTranscribe.Api.Export;

public static partial class TranscriptExporters
{
    private const string NewLine = "\r\n";

    public static string ToTxt(TranscriptDocument d)
    {
        var sb = new StringBuilder();
        foreach (var block in d.Blocks)
        {
            if (sb.Length > 0) sb.Append(NewLine);
            sb.Append($"[{TimeFormat.Clock(block.StartMs)}] {NameOf(d, block)}: {block.Text}{NewLine}");
        }
        return sb.ToString();
    }

    public static string ToSrt(TranscriptDocument d)
    {
        var sb = new StringBuilder();
        for (var i = 0; i < d.Blocks.Count; i++)
        {
            var block = d.Blocks[i];
            if (i > 0) sb.Append(NewLine);
            sb.Append($"{i + 1}{NewLine}{TimeFormat.Srt(block.StartMs)} --> {TimeFormat.Srt(block.EndMs)}{NewLine}{NameOf(d, block)}: {OneLine(block.Text)}{NewLine}");
        }
        return sb.ToString();
    }

    public static byte[] ToDocx(TranscriptMeta m, TranscriptDocument d)
    {
        using var ms = new MemoryStream();
        using (var word = WordprocessingDocument.Create(ms, WordprocessingDocumentType.Document))
        {
            var main = word.AddMainDocumentPart();
            var body = new Body();

            body.Append(new Paragraph(
                new ParagraphProperties(new SpacingBetweenLines { After = "120" }),
                new Run(new RunProperties(new Bold(), new FontSize { Val = "36" }), new Text(m.Name))));

            var duration = TimeFormat.Clock((long)((m.DurationSeconds ?? 0) * 1000));
            body.Append(new Paragraph(
                new ParagraphProperties(new SpacingBetweenLines { After = "240" }),
                new Run(new RunProperties(new Color { Val = "666666" }),
                    new Text($"Tarih: {m.CreatedAt.ToLocalTime():dd.MM.yyyy HH:mm} · Süre: {duration}"))));

            foreach (var block in d.Blocks)
            {
                body.Append(new Paragraph(
                    new ParagraphProperties(new SpacingBetweenLines { After = "160" }),
                    new Run(new RunProperties(new Color { Val = "888888" }), new Text($"[{TimeFormat.Clock(block.StartMs)}] ") { Space = SpaceProcessingModeValues.Preserve }),
                    new Run(new RunProperties(new Bold()), new Text($"{NameOf(d, block)}:")),
                    new Run(new Text($" {block.Text}") { Space = SpaceProcessingModeValues.Preserve })));
            }

            main.Document = new Document(body);
            main.Document.Save();
        }
        return ms.ToArray();
    }

    // A blank line ends an SRT cue, so a block's own line breaks must not reach the file.
    private static string OneLine(string text) => LineBreaks().Replace(text.Trim(), " ");

    [GeneratedRegex(@"\s*[\r\n]+\s*")]
    private static partial Regex LineBreaks();

    private static string NameOf(TranscriptDocument d, TranscriptBlock block) =>
        d.Speakers.TryGetValue(block.SpeakerKey, out var name) ? name : block.SpeakerKey;
}

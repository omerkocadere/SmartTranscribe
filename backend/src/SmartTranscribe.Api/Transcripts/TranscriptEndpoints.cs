using System.ComponentModel;
using System.Text;
using SmartTranscribe.Api.Audio;
using SmartTranscribe.Api.Export;
using SmartTranscribe.Api.Jobs;

namespace SmartTranscribe.Api.Transcripts;

public record TranscriptSummary
{
    public required Guid Id { get; init; }
    public required string Name { get; init; }
    public required DateTimeOffset CreatedAt { get; init; }
    public required JobStatus Status { get; init; }
    public FailureKind? FailureKind { get; init; }
    public string? ErrorMessage { get; init; }
    public double? DurationSeconds { get; init; }
    public decimal? EstimatedCostUsd { get; init; }
    public int PartsTotal { get; init; }
    public int PartsDone { get; init; }
    public required TranscriptionSettings Settings { get; init; }

    public static TranscriptSummary From(TranscriptMeta m) => new()
    {
        Id = m.Id,
        Name = m.Name,
        CreatedAt = m.CreatedAt,
        Status = m.Status,
        FailureKind = m.FailureKind,
        ErrorMessage = m.ErrorMessage,
        DurationSeconds = m.DurationSeconds,
        EstimatedCostUsd = m.EstimatedCostUsd,
        PartsTotal = m.PartsTotal,
        PartsDone = m.PartsDone,
        Settings = m.Settings,
    };
}

public sealed record TranscriptDetail : TranscriptSummary
{
    public TranscriptDocument? Document { get; init; }
    public string? AudioUrl { get; init; }
}

public sealed record BlockUpdate(string Id, string SpeakerKey, string Text);

public sealed record DocumentUpdate(Dictionary<string, string>? Speakers, List<BlockUpdate>? Blocks);

public sealed record RetryRequest(RetryMode Mode);

public static class TranscriptEndpoints
{
    private const int MaxPhrases = 500;
    private static readonly char[] PhraseSeparators = [',', ';', '\n', '\r'];

    public static IEndpointRouteBuilder MapTranscriptEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/transcripts");

        group.MapPost("/", UploadAsync).DisableAntiforgery();
        group.MapGet("/", async (TranscriptStore store, CancellationToken ct) =>
            Results.Ok((await store.ListAsync(ct)).Select(TranscriptSummary.From)));
        group.MapGet("/{id:guid}", GetAsync);
        group.MapPut("/{id:guid}/document", UpdateDocumentAsync);
        group.MapPost("/{id:guid}/retry", RetryAsync);
        group.MapDelete("/{id:guid}", DeleteAsync);
        group.MapGet("/{id:guid}/audio", GetAudioAsync);
        group.MapGet("/{id:guid}/export", ExportAsync);
        return app;
    }

    private static async Task<IResult> ExportAsync(Guid id, string? format, TranscriptStore store, CancellationToken ct)
    {
        if (await store.GetMetaAsync(id, ct) is not { } meta) return NotFound();
        if (meta.Status != JobStatus.Ready || await store.GetDocumentAsync(id, ct) is not { } document)
            return Problem(StatusCodes.Status409Conflict, "Döküm henüz hazır değil.");

        // UTF-8 with BOM so Windows Notepad shows Turkish characters correctly.
        var utf8Bom = new UTF8Encoding(encoderShouldEmitUTF8Identifier: true);
        return format?.ToLowerInvariant() switch
        {
            "txt" => Results.File(utf8Bom.GetPreamble().Concat(utf8Bom.GetBytes(TranscriptExporters.ToTxt(document))).ToArray(),
                "text/plain; charset=utf-8", $"{meta.Name}.txt"),
            "srt" => Results.File(utf8Bom.GetPreamble().Concat(utf8Bom.GetBytes(TranscriptExporters.ToSrt(document))).ToArray(),
                "application/x-subrip; charset=utf-8", $"{meta.Name}.srt"),
            "docx" => Results.File(TranscriptExporters.ToDocx(meta, document),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", $"{meta.Name}.docx"),
            _ => Problem(StatusCodes.Status400BadRequest, "Desteklenmeyen format. txt, srt veya docx kullanın."),
        };
    }

    private static async Task<IResult> UploadAsync(
        HttpRequest request, TranscriptStore store, TranscriptionQueue queue, IAudioTools audio, ILoggerFactory loggers, CancellationToken ct)
    {
        if (!request.HasFormContentType)
            return Problem(StatusCodes.Status400BadRequest, "Dosya seçilmedi.");
        var form = await request.ReadFormAsync(ct);
        var file = form.Files["file"];
        if (file is null || file.Length == 0)
            return Problem(StatusCodes.Status400BadRequest, "Dosya seçilmedi.");

        var settings = new TranscriptionSettings(
            Diarization: !bool.TryParse(form["diarization"], out var diarization) || diarization,
            Style: string.Equals(form["style"], "verbatim", StringComparison.OrdinalIgnoreCase) ? TranscribeStyle.Verbatim : TranscribeStyle.Clean,
            Phrases: ParsePhrases(form["phrases"]),
            ChunkMinutes: null);

        await using var upload = file.OpenReadStream();
        var meta = await store.CreateAsync(file.FileName, upload, settings, ct);

        // Probe before queueing so a broken file is rejected on the spot instead of leaving a failed job in the history.
        try
        {
            await audio.ProbeDurationAsync(Path.Combine(store.FolderOf(meta.Id), meta.UploadFileName!), ct);
        }
        catch (AudioProcessingException ex)
        {
            await store.DeleteAsync(meta.Id, ct);
            if (ex.InnerException is Win32Exception)
                return Problem(StatusCodes.Status503ServiceUnavailable, "ffmpeg bulunamadı. README'deki kurulum adımlarına bakın.");
            loggers.CreateLogger(nameof(TranscriptEndpoints)).LogInformation(ex, "Rejected unreadable upload {FileName}", file.FileName);
            return Problem(StatusCodes.Status422UnprocessableEntity, "Bu dosya okunamadı; bozuk ya da ses dosyası değil.");
        }

        queue.Enqueue(meta.Id);
        return Results.Accepted($"/api/transcripts/{meta.Id}", TranscriptSummary.From(meta));
    }

    private static async Task<IResult> GetAsync(Guid id, TranscriptStore store, CancellationToken ct)
    {
        if (await store.GetMetaAsync(id, ct) is not { } meta) return NotFound();
        var document = meta.Status == JobStatus.Ready ? await store.GetDocumentAsync(id, ct) : null;
        var summary = TranscriptSummary.From(meta);
        return Results.Ok(new TranscriptDetail
        {
            Id = summary.Id,
            Name = summary.Name,
            CreatedAt = summary.CreatedAt,
            Status = summary.Status,
            FailureKind = summary.FailureKind,
            ErrorMessage = summary.ErrorMessage,
            DurationSeconds = summary.DurationSeconds,
            EstimatedCostUsd = summary.EstimatedCostUsd,
            PartsTotal = summary.PartsTotal,
            PartsDone = summary.PartsDone,
            Settings = summary.Settings,
            Document = document,
            AudioUrl = meta.AudioFileName is null ? null : $"/api/transcripts/{id}/audio",
        });
    }

    private static async Task<IResult> UpdateDocumentAsync(Guid id, DocumentUpdate update, TranscriptStore store, CancellationToken ct)
    {
        if (await store.GetMetaAsync(id, ct) is not { } meta) return NotFound();
        if (meta.Status != JobStatus.Ready || await store.GetDocumentAsync(id, ct) is not { } document)
            return Problem(StatusCodes.Status409Conflict, "Döküm şu an yeniden oluşturuluyor; düzenleme kaydedilmedi.");

        var speakers = new Dictionary<string, string>(document.Speakers);
        foreach (var (key, name) in update.Speakers ?? [])
        {
            if (!speakers.ContainsKey(key)) return Problem(StatusCodes.Status400BadRequest, $"Bilinmeyen konuşmacı: {key}");
            if (string.IsNullOrWhiteSpace(name)) return Problem(StatusCodes.Status400BadRequest, "Konuşmacı adı boş olamaz.");
            speakers[key] = name.Trim();
        }

        var blocks = document.Blocks.ToList();
        var indexById = blocks.Select((b, i) => (b.Id, i)).ToDictionary(x => x.Id, x => x.i);
        foreach (var change in update.Blocks ?? [])
        {
            if (!indexById.TryGetValue(change.Id, out var index)) return Problem(StatusCodes.Status400BadRequest, $"Bilinmeyen blok: {change.Id}");
            if (!speakers.ContainsKey(change.SpeakerKey)) return Problem(StatusCodes.Status400BadRequest, $"Bilinmeyen konuşmacı: {change.SpeakerKey}");
            blocks[index] = blocks[index] with { SpeakerKey = change.SpeakerKey, Text = change.Text ?? "" };
        }

        await store.SaveDocumentAsync(id, document with { Blocks = blocks, Speakers = speakers }, ct);
        return Results.NoContent();
    }

    private static async Task<IResult> RetryAsync(Guid id, RetryRequest request, TranscriptStore store, TranscriptionQueue queue, CancellationToken ct)
    {
        if (await store.GetMetaAsync(id, ct) is not { } meta) return NotFound();
        if (IsProcessing(meta)) return Problem(StatusCodes.Status409Conflict, "Döküm şu an işleniyor.");

        var settings = request.Mode switch
        {
            RetryMode.Chunked => meta.Settings with { Diarization = true, ChunkMinutes = 30 },
            RetryMode.NoDiarization => meta.Settings with { Diarization = false, ChunkMinutes = null },
            _ => meta.Settings,
        };
        store.DeleteDocument(id);
        meta = meta with { Settings = settings, Status = JobStatus.Queued, FailureKind = null, ErrorMessage = null };
        await store.SaveMetaAsync(meta, ct);
        queue.Enqueue(id);
        return Results.Accepted($"/api/transcripts/{id}", TranscriptSummary.From(meta));
    }

    private static async Task<IResult> DeleteAsync(Guid id, TranscriptStore store, CancellationToken ct)
    {
        if (await store.GetMetaAsync(id, ct) is not { } meta) return NotFound();
        if (IsProcessing(meta)) return Problem(StatusCodes.Status409Conflict, "Döküm şu an işleniyor.");
        await store.DeleteAsync(id, ct);
        return Results.NoContent();
    }

    private static async Task<IResult> GetAudioAsync(Guid id, TranscriptStore store, CancellationToken ct)
    {
        if (await store.GetMetaAsync(id, ct) is not { AudioFileName: { } fileName }) return NotFound();
        var path = Path.Combine(store.FolderOf(id), fileName);
        if (!File.Exists(path)) return NotFound();
        var contentType = Path.GetExtension(fileName) == ".mp3" ? "audio/mpeg" : "audio/flac";
        return Results.File(path, contentType, enableRangeProcessing: true);
    }

    private static List<string> ParsePhrases(string? raw) =>
        (raw ?? "")
            .Split(PhraseSeparators, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(MaxPhrases)
            .ToList();

    private static bool IsProcessing(TranscriptMeta meta) =>
        meta.Status is JobStatus.Queued or JobStatus.Converting or JobStatus.Transcribing;

    private static IResult NotFound() => Problem(StatusCodes.Status404NotFound, "Döküm bulunamadı.");

    private static IResult Problem(int status, string detail) => Results.Problem(detail: detail, statusCode: status);
}

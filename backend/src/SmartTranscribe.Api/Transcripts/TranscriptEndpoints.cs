using System.ComponentModel;
using System.Text;
using SmartTranscribe.Api.Audio;
using SmartTranscribe.Api.Export;
using SmartTranscribe.Api.Jobs;
using SmartTranscribe.Api.Organizer;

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
    public string? ColorId { get; init; }
    public IReadOnlyList<string> TagIds { get; init; } = [];
    public string Note { get; init; } = "";

    /// <param name="visible">The recording's organization already filtered by the catalog (see <see cref="OrganizerStore.Visible"/>).</param>
    public static TranscriptSummary From(TranscriptMeta m, RecordingOrganization visible) => new()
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
        ColorId = visible.ColorId,
        TagIds = visible.TagIds,
        Note = visible.Note,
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

public sealed record OrganizationUpdate(string? ColorId, List<string>? TagIds, string? Note);

/// <param name="SetColor">False leaves every color alone (ColorId is then ignored); true writes <paramref name="ColorId"/>, null meaning "remove the color".</param>
/// <param name="AddTagIds">Applied before <paramref name="RemoveTagIds"/>, so an id in both ends up removed.</param>
public sealed record BulkOrganizeRequest(List<Guid> Ids, bool SetColor, string? ColorId, List<string>? AddTagIds, List<string>? RemoveTagIds);

/// <param name="NotFound">Ids that match no recording, including ones deleted while the request ran.</param>
/// <param name="Failed">Recordings whose files could not be read or written (locked, no access); they are unchanged and a repeat may succeed.</param>
public sealed record BulkOrganizeResult(IReadOnlyList<Guid> Updated, IReadOnlyList<Guid> NotFound, IReadOnlyList<Guid> Failed);

public sealed record BulkDeleteRequest(List<Guid> Ids);

/// <param name="Skipped">Recordings still being processed; they are left untouched.</param>
/// <param name="Failed">Recordings whose folder could not be removed (a file in it is locked); a repeat may succeed.</param>
public sealed record BulkDeleteResult(IReadOnlyList<Guid> Deleted, IReadOnlyList<Guid> Skipped, IReadOnlyList<Guid> NotFound, IReadOnlyList<Guid> Failed);

public static class TranscriptEndpoints
{
    private const int MaxPhrases = 500;
    private static readonly char[] PhraseSeparators = [',', ';', '\n', '\r'];

    public static IEndpointRouteBuilder MapTranscriptEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/transcripts");

        group.MapPost("/", UploadAsync).DisableAntiforgery();
        group.MapGet("/", ListAsync);
        group.MapGet("/{id:guid}", GetAsync);
        group.MapPut("/{id:guid}/document", UpdateDocumentAsync);
        group.MapPut("/{id:guid}/organization", UpdateOrganizationAsync);
        // Literal routes: "{id:guid}" cannot match them, so they never compete with the per-recording routes.
        group.MapPost("/organization/bulk", BulkOrganizeAsync);
        group.MapPost("/bulk-delete", BulkDeleteAsync);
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
        // A recording that was just uploaded cannot have been organized yet.
        return Results.Accepted($"/api/transcripts/{meta.Id}", TranscriptSummary.From(meta, RecordingOrganization.Empty));
    }

    private static async Task<IResult> ListAsync(TranscriptStore store, OrganizerStore organizer, CancellationToken ct)
    {
        // The catalog is read once for the whole list; each recording then costs one small organize.json read.
        var catalog = await organizer.GetCatalogOrEmptyAsync(ct);
        var summaries = new List<TranscriptSummary>();
        foreach (var meta in await store.ListAsync(ct))
            summaries.Add(TranscriptSummary.From(meta, OrganizerStore.Visible(await organizer.GetAsync(meta.Id, ct), catalog)));
        return Results.Ok(summaries);
    }

    private static async Task<IResult> GetAsync(Guid id, TranscriptStore store, OrganizerStore organizer, CancellationToken ct)
    {
        if (await store.GetMetaAsync(id, ct) is not { } meta) return NotFound();
        var document = meta.Status == JobStatus.Ready ? await store.GetDocumentAsync(id, ct) : null;
        var catalog = await organizer.GetCatalogOrEmptyAsync(ct);
        var summary = TranscriptSummary.From(meta, OrganizerStore.Visible(await organizer.GetAsync(id, ct), catalog));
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
            ColorId = summary.ColorId,
            TagIds = summary.TagIds,
            Note = summary.Note,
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

    /// <summary>
    /// Replaces the recording's color, tags and note whatever its status: they live in organize.json, which neither the worker nor retry touches.
    /// </summary>
    private static async Task<IResult> UpdateOrganizationAsync(
        Guid id, OrganizationUpdate update, TranscriptStore store, OrganizerStore organizer, CancellationToken ct)
    {
        if (await store.GetMetaAsync(id, ct) is null) return NotFound();

        var tagIds = (update.TagIds ?? []).Distinct().ToList();
        if (OrganizationRules.Check(await organizer.GetCatalogAsync(ct), update.ColorId, tagIds, update.Note) is { } error)
            return Problem(StatusCodes.Status400BadRequest, error);

        await organizer.UpdateAsync(id, _ => new RecordingOrganization(update.ColorId, tagIds, update.Note ?? ""), ct);
        return Results.NoContent();
    }

    /// <summary>
    /// One request for the whole selection. The catalog is checked once, before any recording is touched, so a bad id fails
    /// the request as a whole; after that each recording is updated on its own and is idempotent, so a repeat is safe.
    /// A recording that cannot be read or written right now is reported in <see cref="BulkOrganizeResult.Failed"/> and the rest still go through.
    /// </summary>
    private static async Task<IResult> BulkOrganizeAsync(
        BulkOrganizeRequest request, TranscriptStore store, OrganizerStore organizer, ILoggerFactory loggers, CancellationToken ct)
    {
        var ids = (request.Ids ?? []).Distinct().ToList();
        if (ids.Count == 0) return Problem(StatusCodes.Status400BadRequest, "Kayıt seçilmedi.");

        var add = (request.AddTagIds ?? []).Distinct().ToList();
        var remove = (request.RemoveTagIds ?? []).Distinct().ToList();
        var colorId = request.SetColor ? request.ColorId : null;
        if (OrganizationRules.Check(await organizer.GetCatalogAsync(ct), colorId, add.Concat(remove), note: null) is { } error)
            return Problem(StatusCodes.Status400BadRequest, error);

        var updated = new List<Guid>();
        var notFound = new List<Guid>();
        var failed = new List<Guid>();
        foreach (var id in ids)
        {
            try
            {
                if (await store.GetMetaAsync(id, ct) is null)
                {
                    notFound.Add(id);
                    continue;
                }

                await organizer.UpdateAsync(id, org => org with
                {
                    ColorId = request.SetColor ? colorId : org.ColorId,
                    // Union keeps the existing order and appends the new ids; removing last makes an id in both lists end up removed.
                    TagIds = org.TagIds.Union(add).Except(remove).ToList(),
                }, ct);
                updated.Add(id);
            }
            catch (DirectoryNotFoundException)
            {
                // Deleted between the check above and the write.
                notFound.Add(id);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                loggers.CreateLogger(nameof(TranscriptEndpoints)).LogWarning(ex, "Bulk organize could not update recording {Id}", id);
                failed.Add(id);
            }
        }
        return Results.Ok(new BulkOrganizeResult(updated, notFound, failed));
    }

    /// <summary>Like <see cref="BulkOrganizeAsync"/>, one recording whose folder cannot be removed does not stop the others.</summary>
    private static async Task<IResult> BulkDeleteAsync(BulkDeleteRequest request, TranscriptStore store, ILoggerFactory loggers, CancellationToken ct)
    {
        var ids = (request.Ids ?? []).Distinct().ToList();
        if (ids.Count == 0) return Problem(StatusCodes.Status400BadRequest, "Kayıt seçilmedi.");

        var deleted = new List<Guid>();
        var skipped = new List<Guid>();
        var notFound = new List<Guid>();
        var failed = new List<Guid>();
        foreach (var id in ids)
        {
            try
            {
                if (await store.GetMetaAsync(id, ct) is not { } meta) notFound.Add(id);
                else if (IsProcessing(meta)) skipped.Add(id);
                else
                {
                    await store.DeleteAsync(id, ct);
                    deleted.Add(id);
                }
            }
            catch (DirectoryNotFoundException)
            {
                notFound.Add(id);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                loggers.CreateLogger(nameof(TranscriptEndpoints)).LogWarning(ex, "Bulk delete could not remove recording {Id}", id);
                failed.Add(id);
            }
        }
        return Results.Ok(new BulkDeleteResult(deleted, skipped, notFound, failed));
    }

    private static async Task<IResult> RetryAsync(
        Guid id, RetryRequest request, TranscriptStore store, OrganizerStore organizer, TranscriptionQueue queue, CancellationToken ct)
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
        var catalog = await organizer.GetCatalogOrEmptyAsync(ct);
        return Results.Accepted($"/api/transcripts/{id}", TranscriptSummary.From(meta, OrganizerStore.Visible(await organizer.GetAsync(id, ct), catalog)));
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

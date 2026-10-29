using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using SmartTranscribe.Api.Storage;
using SmartTranscribe.Api.Transcripts;

namespace SmartTranscribe.Api.Organizer;

/// <summary>
/// Colors, tags and notes live in files of their own: the catalog in {root}/organizer.json and a recording's
/// choices in its folder as organize.json. They stay out of meta.json because the transcription worker keeps
/// saving its own copy of that file for minutes and would overwrite anything written there meanwhile.
/// </summary>
public sealed class OrganizerStore(string root, TranscriptStore transcripts, ILogger<OrganizerStore>? logger = null)
{
    private const string CatalogFile = "organizer.json";
    private const string OrganizationFile = "organize.json";

    private readonly ILogger log = logger ?? NullLogger<OrganizerStore>.Instance;
    private readonly SemaphoreSlim catalogGate = new(1, 1);
    private readonly ConcurrentDictionary<Guid, SemaphoreSlim> gates = new();

    private string CatalogPath => Path.Combine(root, CatalogFile);

    private string OrganizationPath(Guid id) => Path.Combine(transcripts.FolderOf(id), OrganizationFile);

    /// <summary>The first call on a fresh data folder writes the starter colors; deleting them all later keeps them gone.</summary>
    public async Task<OrganizerCatalog> GetCatalogAsync(CancellationToken ct) =>
        await JsonFiles.ReadAsync<OrganizerCatalog>(CatalogPath, ct)
        ?? await UpdateCatalogAsync(current => (current, current), ct);

    /// <summary>
    /// For screens that must keep working when organizer.json is damaged: an unreadable catalog counts as empty,
    /// so no color or tag is shown until the file is repaired. The organizer endpoints use <see cref="GetCatalogAsync"/> and report the damage instead.
    /// </summary>
    public async Task<OrganizerCatalog> GetCatalogOrEmptyAsync(CancellationToken ct)
    {
        try
        {
            return await GetCatalogAsync(ct);
        }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
            log.LogWarning("Ignoring unreadable {File}: {Reason}", CatalogPath, ex.Message);
            return new OrganizerCatalog([], []);
        }
    }

    /// <summary>Read-modify-write under one lock; if <paramref name="change"/> throws, nothing is written.</summary>
    public async Task<T> UpdateCatalogAsync<T>(Func<OrganizerCatalog, (OrganizerCatalog Next, T Result)> change, CancellationToken ct)
    {
        await catalogGate.WaitAsync(ct);
        try
        {
            var current = await JsonFiles.ReadAsync<OrganizerCatalog>(CatalogPath, ct) ?? Seed();
            var (next, result) = change(current);
            Directory.CreateDirectory(root);
            await JsonFiles.WriteAsync(CatalogPath, next, ct);
            return result;
        }
        finally
        {
            catalogGate.Release();
        }
    }

    /// <summary>An organize.json that cannot be read counts as empty, so one damaged file never breaks the lists; the next save replaces it.</summary>
    public async Task<RecordingOrganization> GetAsync(Guid id, CancellationToken ct)
    {
        try
        {
            return await ReadAsync(id, ct);
        }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
            log.LogWarning("Ignoring unreadable {File}: {Reason}", OrganizationPath(id), ex.Message);
            return RecordingOrganization.Empty;
        }
    }

    /// <param name="change">Always receives non-null lists. Only a corrupt file is replaced; if the file merely cannot be read right now
    /// (locked, no access) the exception propagates and nothing is written, so a transient failure never wipes what the user saved.</param>
    /// <exception cref="DirectoryNotFoundException">The recording's folder is gone, e.g. deleted while this call waited for the lock.</exception>
    public async Task<RecordingOrganization> UpdateAsync(Guid id, Func<RecordingOrganization, RecordingOrganization> change, CancellationToken ct)
    {
        var gate = gates.GetOrAdd(id, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            var next = change(await ReadOrEmptyIfCorruptAsync(id, ct));
            await JsonFiles.WriteAsync(OrganizationPath(id), next, ct);
            return next;
        }
        finally
        {
            gate.Release();
        }
    }

    private async Task<RecordingOrganization> ReadOrEmptyIfCorruptAsync(Guid id, CancellationToken ct)
    {
        try
        {
            return await ReadAsync(id, ct);
        }
        catch (JsonException ex)
        {
            log.LogWarning("Replacing corrupt {File}: {Reason}", OrganizationPath(id), ex.Message);
            return RecordingOrganization.Empty;
        }
    }

    /// <summary>A file that is valid JSON but lacks a member deserializes it as null, whatever the record's types say.</summary>
    private async Task<RecordingOrganization> ReadAsync(Guid id, CancellationToken ct)
    {
        var org = await JsonFiles.ReadAsync<RecordingOrganization>(OrganizationPath(id), ct) ?? RecordingOrganization.Empty;
        return org with { TagIds = org.TagIds ?? [], Note = org.Note ?? "" };
    }

    /// <summary>The recording's organization as the UI should see it: ids missing from the catalog are dropped, order kept.</summary>
    public static RecordingOrganization Visible(RecordingOrganization org, OrganizerCatalog catalog)
    {
        var colorIds = catalog.Colors.Select(c => c.Id).ToHashSet();
        var tagIds = catalog.Tags.Select(t => t.Id).ToHashSet();
        return org with
        {
            ColorId = org.ColorId is { } colorId && colorIds.Contains(colorId) ? colorId : null,
            // A file that is valid JSON but lacks a member deserializes it as null, whatever the record's types say.
            TagIds = (org.TagIds ?? []).Where(tagIds.Contains).ToList(),
            Note = org.Note ?? "",
        };
    }

    private static OrganizerCatalog Seed() => new(
        [
            new(NewId(), "Önemli", "red"),
            new(NewId(), "Yapılacak", "yellow"),
            new(NewId(), "Yapıldı", "green"),
        ],
        []);

    private static string NewId() => Guid.NewGuid().ToString("N");
}

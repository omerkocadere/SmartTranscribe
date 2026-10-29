using System.Collections.Concurrent;
using SmartTranscribe.Api.Storage;
using SmartTranscribe.Api.Transcripts;

namespace SmartTranscribe.Api.Organizer;

/// <summary>
/// Colors, tags and notes live in files of their own: the catalog in {root}/organizer.json and a recording's
/// choices in its folder as organize.json. They stay out of meta.json because the transcription worker keeps
/// saving its own copy of that file for minutes and would overwrite anything written there meanwhile.
/// </summary>
public sealed class OrganizerStore(string root, TranscriptStore transcripts)
{
    private const string CatalogFile = "organizer.json";
    private const string OrganizationFile = "organize.json";

    private readonly SemaphoreSlim catalogGate = new(1, 1);
    private readonly ConcurrentDictionary<Guid, SemaphoreSlim> gates = new();

    private string CatalogPath => Path.Combine(root, CatalogFile);

    private string OrganizationPath(Guid id) => Path.Combine(transcripts.FolderOf(id), OrganizationFile);

    /// <summary>The first call on a fresh data folder writes the starter colors; deleting them all later keeps them gone.</summary>
    public async Task<OrganizerCatalog> GetCatalogAsync(CancellationToken ct) =>
        await JsonFiles.ReadAsync<OrganizerCatalog>(CatalogPath, ct)
        ?? await UpdateCatalogAsync(current => (current, current), ct);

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

    public async Task<RecordingOrganization> GetAsync(Guid id, CancellationToken ct) =>
        await JsonFiles.ReadAsync<RecordingOrganization>(OrganizationPath(id), ct) ?? RecordingOrganization.Empty;

    public async Task<RecordingOrganization> UpdateAsync(Guid id, Func<RecordingOrganization, RecordingOrganization> change, CancellationToken ct)
    {
        var gate = gates.GetOrAdd(id, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            var next = change(await GetAsync(id, ct));
            await JsonFiles.WriteAsync(OrganizationPath(id), next, ct);
            return next;
        }
        finally
        {
            gate.Release();
        }
    }

    /// <summary>The recording's organization as the UI should see it: ids missing from the catalog are dropped, order kept.</summary>
    public static RecordingOrganization Visible(RecordingOrganization org, OrganizerCatalog catalog)
    {
        var colorIds = catalog.Colors.Select(c => c.Id).ToHashSet();
        var tagIds = catalog.Tags.Select(t => t.Id).ToHashSet();
        return org with
        {
            ColorId = org.ColorId is { } colorId && colorIds.Contains(colorId) ? colorId : null,
            TagIds = org.TagIds.Where(tagIds.Contains).ToList(),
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

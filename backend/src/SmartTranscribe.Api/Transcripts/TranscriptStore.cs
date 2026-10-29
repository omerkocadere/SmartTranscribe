using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using SmartTranscribe.Api.Storage;

namespace SmartTranscribe.Api.Transcripts;

/// <summary>One folder per transcript under {root}/transcripts/{id:N}; no database.</summary>
public sealed class TranscriptStore(string root, ILogger<TranscriptStore>? logger = null)
{
    private const string MetaFile = "meta.json";
    private const string DocumentFile = "transcript.json";

    private readonly ILogger log = logger ?? NullLogger<TranscriptStore>.Instance;
    private readonly ConcurrentDictionary<Guid, SemaphoreSlim> locks = new();

    private string TranscriptsRoot => Path.Combine(root, "transcripts");

    public string FolderOf(Guid id) => Path.Combine(TranscriptsRoot, id.ToString("N"));

    public async Task<TranscriptMeta> CreateAsync(string originalFileName, Stream upload, TranscriptionSettings settings, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        var folder = Directory.CreateDirectory(FolderOf(id)).FullName;
        var uploadFileName = "upload" + Path.GetExtension(originalFileName).ToLowerInvariant();
        await using (var file = File.Create(Path.Combine(folder, uploadFileName)))
            await upload.CopyToAsync(file, ct);

        var now = DateTimeOffset.Now;
        var meta = new TranscriptMeta
        {
            Id = id,
            Name = Path.GetFileNameWithoutExtension(originalFileName),
            OriginalFileName = Path.GetFileName(originalFileName),
            CreatedAt = now,
            UpdatedAt = now,
            Status = JobStatus.Queued,
            Settings = settings,
            UploadFileName = uploadFileName,
        };
        await JsonFiles.WriteAsync(Path.Combine(folder, MetaFile), meta, ct);
        return meta;
    }

    public Task<TranscriptMeta?> GetMetaAsync(Guid id, CancellationToken ct) => JsonFiles.ReadAsync<TranscriptMeta>(Path.Combine(FolderOf(id), MetaFile), ct);

    public async Task SaveMetaAsync(TranscriptMeta meta, CancellationToken ct)
    {
        var gate = locks.GetOrAdd(meta.Id, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            await JsonFiles.WriteAsync(Path.Combine(FolderOf(meta.Id), MetaFile), meta with { UpdatedAt = DateTimeOffset.Now }, ct);
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task<IReadOnlyList<TranscriptMeta>> ListAsync(CancellationToken ct)
    {
        if (!Directory.Exists(TranscriptsRoot)) return [];
        var metas = new List<TranscriptMeta>();
        foreach (var folder in Directory.EnumerateDirectories(TranscriptsRoot))
        {
            try
            {
                if (await JsonFiles.ReadAsync<TranscriptMeta>(Path.Combine(folder, MetaFile), ct) is { } meta)
                    metas.Add(meta);
            }
            catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
            {
                log.LogWarning(ex, "Skipping unreadable transcript folder {Folder}", folder);
            }
        }
        return metas.OrderByDescending(m => m.CreatedAt).ToList();
    }

    public Task<TranscriptDocument?> GetDocumentAsync(Guid id, CancellationToken ct) => JsonFiles.ReadAsync<TranscriptDocument>(Path.Combine(FolderOf(id), DocumentFile), ct);

    public Task SaveDocumentAsync(Guid id, TranscriptDocument document, CancellationToken ct) => JsonFiles.WriteAsync(Path.Combine(FolderOf(id), DocumentFile), document, ct);

    public void DeleteDocument(Guid id) => File.Delete(Path.Combine(FolderOf(id), DocumentFile));

    public Task SaveRawPartAsync(Guid id, int partIndex, string rawJson, CancellationToken ct) => JsonFiles.WriteTextAsync(RawPartPath(id, partIndex), rawJson, ct);

    public async Task<string?> ReadRawPartAsync(Guid id, int partIndex, CancellationToken ct)
    {
        var path = RawPartPath(id, partIndex);
        return await JsonFiles.WithFileRetryAsync(async () => File.Exists(path) ? await File.ReadAllTextAsync(path, ct) : null, ct);
    }

    public void DeleteRawParts(Guid id)
    {
        var folder = FolderOf(id);
        if (!Directory.Exists(folder)) return;
        foreach (var file in Directory.EnumerateFiles(folder, "azure-raw-p*.json"))
            File.Delete(file);
    }

    public Task DeleteAsync(Guid id, CancellationToken ct)
    {
        var folder = FolderOf(id);
        if (Directory.Exists(folder)) Directory.Delete(folder, recursive: true);
        locks.TryRemove(id, out _);
        return Task.CompletedTask;
    }

    private string RawPartPath(Guid id, int partIndex) => Path.Combine(FolderOf(id), $"azure-raw-p{partIndex}.json");
}

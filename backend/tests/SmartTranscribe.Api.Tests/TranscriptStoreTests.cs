namespace SmartTranscribe.Api.Tests;

public sealed class TranscriptStoreTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("st-store-").FullName;
    private readonly TranscriptStore store;
    private readonly TranscriptionSettings settings = new(true, TranscribeStyle.Clean, ["Ünal Bey"], null);
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public TranscriptStoreTests() => store = new TranscriptStore(root);

    public void Dispose() => Directory.Delete(root, true);

    [Fact]
    public async Task Create_writes_upload_and_queued_meta()
    {
        var m = await store.CreateAsync("Eli 3.m4a", new MemoryStream([1, 2, 3]), settings, Ct);
        Assert.Equal("Eli 3", m.Name);
        Assert.Equal("Eli 3.m4a", m.OriginalFileName);
        Assert.Equal(JobStatus.Queued, m.Status);
        Assert.Equal("upload.m4a", m.UploadFileName);
        Assert.Equal([1, 2, 3], await File.ReadAllBytesAsync(Path.Combine(store.FolderOf(m.Id), m.UploadFileName!), Ct));
        var back = await store.GetMetaAsync(m.Id, Ct);
        Assert.Equal(m.Id, back!.Id);
        Assert.Equal(settings.Phrases, back.Settings.Phrases);
    }

    [Fact]
    public async Task GetMeta_returns_null_for_unknown_id()
        => Assert.Null(await store.GetMetaAsync(Guid.NewGuid(), Ct));

    [Fact]
    public async Task List_is_newest_first_and_skips_corrupt_meta()
    {
        var a = await store.CreateAsync("a.m4a", Stream.Null, settings, Ct);
        await Task.Delay(10, Ct);
        var b = await store.CreateAsync("b.m4a", Stream.Null, settings, Ct);
        var bad = Directory.CreateDirectory(Path.Combine(root, "transcripts", Guid.NewGuid().ToString("N")));
        await File.WriteAllTextAsync(Path.Combine(bad.FullName, "meta.json"), "{not json", Ct);
        Assert.Equal([b.Id, a.Id], (await store.ListAsync(Ct)).Select(m => m.Id));
    }

    [Fact]
    public async Task SaveMeta_updates_status_and_timestamp()
    {
        var m = await store.CreateAsync("a.m4a", Stream.Null, settings, Ct);
        await store.SaveMetaAsync(m with { Status = JobStatus.Ready }, Ct);
        var back = (await store.GetMetaAsync(m.Id, Ct))!;
        Assert.Equal(JobStatus.Ready, back.Status);
        Assert.True(back.UpdatedAt >= m.UpdatedAt);
    }

    [Fact]
    public async Task Document_round_trips_with_turkish_text()
    {
        var id = (await store.CreateAsync("a.m4a", Stream.Null, settings, Ct)).Id;
        var doc = new TranscriptDocument(
            [new("b00001", 0, 1000, "S1", "Şöyle güzel ığdır")],
            new Dictionary<string, string> { ["S1"] = "Ünal Bey" },
            [new("singleSpeaker", "uyarı")]);
        await store.SaveDocumentAsync(id, doc, Ct);
        var back = await store.GetDocumentAsync(id, Ct);
        Assert.Equal(doc.Blocks, back!.Blocks);
        Assert.Equal("Ünal Bey", back.Speakers["S1"]);
        Assert.Equal(doc.Warnings, back.Warnings);
        Assert.Contains("Şöyle güzel ığdır", await File.ReadAllTextAsync(Path.Combine(store.FolderOf(id), "transcript.json"), Ct));
        store.DeleteDocument(id);
        Assert.Null(await store.GetDocumentAsync(id, Ct));
    }

    [Fact]
    public async Task Raw_parts_save_read_and_delete()
    {
        var id = (await store.CreateAsync("a.m4a", Stream.Null, settings, Ct)).Id;
        await store.SaveRawPartAsync(id, 2, "{\"x\":1}", Ct);
        Assert.Equal("{\"x\":1}", await store.ReadRawPartAsync(id, 2, Ct));
        Assert.Null(await store.ReadRawPartAsync(id, 1, Ct));
        store.DeleteRawParts(id);
        Assert.Null(await store.ReadRawPartAsync(id, 2, Ct));
    }

    [Fact]
    public async Task Save_succeeds_while_a_reader_briefly_holds_the_file()
    {
        var m = await store.CreateAsync("a.m4a", Stream.Null, settings, Ct);
        var metaPath = Path.Combine(store.FolderOf(m.Id), "meta.json");
        var reader = new FileStream(metaPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);

        var save = store.SaveMetaAsync(m with { Status = JobStatus.Ready }, Ct);
        await Task.Delay(60, Ct);
        await reader.DisposeAsync();
        await save;

        Assert.Equal(JobStatus.Ready, (await store.GetMetaAsync(m.Id, Ct))!.Status);
    }

    [Fact]
    public async Task Delete_removes_folder()
    {
        var id = (await store.CreateAsync("a.m4a", Stream.Null, settings, Ct)).Id;
        await store.DeleteAsync(id, Ct);
        Assert.False(Directory.Exists(store.FolderOf(id)));
        Assert.Empty(await store.ListAsync(Ct));
    }
}

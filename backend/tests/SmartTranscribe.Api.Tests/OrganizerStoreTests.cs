using SmartTranscribe.Api.Organizer;

namespace SmartTranscribe.Api.Tests;

public sealed class OrganizerStoreTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("st-organizer-").FullName;
    private readonly TranscriptStore transcripts;
    private readonly OrganizerStore store;
    private readonly TranscriptionSettings settings = new(true, TranscribeStyle.Clean, [], null);
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public OrganizerStoreTests()
    {
        transcripts = new TranscriptStore(root);
        store = new OrganizerStore(root, transcripts);
    }

    public void Dispose() => Directory.Delete(root, true);

    [Fact]
    public async Task Catalog_is_seeded_once_with_three_colors()
    {
        var first = await store.GetCatalogAsync(Ct);
        Assert.Equal(
            [("Önemli", "red"), ("Yapılacak", "yellow"), ("Yapıldı", "green")],
            first.Colors.Select(c => (c.Name, c.Tone)));
        Assert.Empty(first.Tags);

        Assert.Equal(first.Colors, (await store.GetCatalogAsync(Ct)).Colors);

        await store.UpdateCatalogAsync(c => (c with { Colors = [] }, 0), Ct);
        Assert.Empty((await store.GetCatalogAsync(Ct)).Colors);
    }

    [Fact]
    public async Task Concurrent_first_reads_seed_a_single_catalog()
    {
        var catalogs = await Task.WhenAll(Enumerable.Range(0, 10).Select(_ => Task.Run(() => store.GetCatalogAsync(Ct), Ct)));
        var ids = catalogs.Select(c => string.Join(",", c.Colors.Select(x => x.Id))).Distinct();
        Assert.Single(ids);
        Assert.Equal(ids.Single(), string.Join(",", (await store.GetCatalogAsync(Ct)).Colors.Select(x => x.Id)));
    }

    [Fact]
    public async Task Concurrent_catalog_updates_are_not_lost()
    {
        await Task.WhenAll(Enumerable.Range(0, 20).Select(i => Task.Run(() =>
            store.UpdateCatalogAsync(c => (c with { Tags = [.. c.Tags, new OrganizerTag($"t{i}", $"Etiket {i}")] }, 0), Ct), Ct)));

        Assert.Equal(20, (await store.GetCatalogAsync(Ct)).Tags.Count);
    }

    [Fact]
    public async Task Catalog_update_that_throws_writes_nothing()
    {
        var before = await store.GetCatalogAsync(Ct);
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            store.UpdateCatalogAsync<int>(_ => throw new InvalidOperationException("nope"), Ct));
        var after = await store.GetCatalogAsync(Ct);
        Assert.Equal(before.Colors, after.Colors);
        Assert.Empty(after.Tags);
    }

    [Fact]
    public async Task Organization_defaults_to_empty_and_round_trips()
    {
        var id = (await transcripts.CreateAsync("a.m4a", Stream.Null, settings, Ct)).Id;

        var empty = await store.GetAsync(id, Ct);
        Assert.Null(empty.ColorId);
        Assert.Empty(empty.TagIds);
        Assert.Equal("", empty.Note);

        var saved = await store.UpdateAsync(id, o => o with { ColorId = "c1", TagIds = ["t2", "t1"], Note = "Şöyle bir not" }, Ct);
        var back = await store.GetAsync(id, Ct);
        Assert.Equal("c1", back.ColorId);
        Assert.Equal(["t2", "t1"], back.TagIds);
        Assert.Equal("Şöyle bir not", back.Note);
        Assert.Equal(saved.ColorId, back.ColorId);
        Assert.Equal(saved.TagIds, back.TagIds);
        Assert.Equal(saved.Note, back.Note);
    }

    [Fact]
    public async Task Organization_with_missing_members_reads_as_empty_lists_and_updates_can_extend_them()
    {
        var id = (await transcripts.CreateAsync("a.m4a", Stream.Null, settings, Ct)).Id;
        await File.WriteAllTextAsync(Path.Combine(transcripts.FolderOf(id), "organize.json"), """{ "colorId": "c1" }""", Ct);

        var read = await store.GetAsync(id, Ct);
        Assert.Equal("c1", read.ColorId);
        Assert.Empty(read.TagIds);
        Assert.Equal("", read.Note);

        // The change function must never see a null list, or a bulk "add tag" would crash on such a file.
        var updated = await store.UpdateAsync(id, o => o with { TagIds = [.. o.TagIds, "t1"], Note = o.Note + "x" }, Ct);
        Assert.Equal("c1", updated.ColorId);
        Assert.Equal(["t1"], updated.TagIds);
        Assert.Equal("x", updated.Note);
    }

    [Fact]
    public async Task Update_leaves_a_file_it_could_not_read_untouched_while_display_reads_treat_it_as_empty()
    {
        var id = (await transcripts.CreateAsync("a.m4a", Stream.Null, settings, Ct)).Id;
        await store.UpdateAsync(id, o => o with { ColorId = "c1", Note = "kalmalı" }, Ct);
        var path = Path.Combine(transcripts.FolderOf(id), "organize.json");
        var before = await File.ReadAllTextAsync(path, Ct);
        var changeCalled = false;

        // An exclusive handle stands in for a lock that outlasts the read retries (antivirus, indexer).
        await using (new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.None))
        {
            await Assert.ThrowsAsync<IOException>(() => store.UpdateAsync(id, o =>
            {
                changeCalled = true;
                return o with { Note = "ezildi" };
            }, Ct));

            Assert.Equal("", (await store.GetAsync(id, Ct)).Note);
        }

        Assert.False(changeCalled);
        Assert.Equal(before, await File.ReadAllTextAsync(path, Ct));
    }

    [Fact]
    public async Task Concurrent_organization_updates_are_not_lost()
    {
        var id = (await transcripts.CreateAsync("a.m4a", Stream.Null, settings, Ct)).Id;

        await Task.WhenAll(Enumerable.Range(0, 20).Select(i => Task.Run(() =>
            store.UpdateAsync(id, o => o with { TagIds = [.. o.TagIds, $"t{i}"] }, Ct), Ct)));

        Assert.Equal(20, (await store.GetAsync(id, Ct)).TagIds.Count);
    }

    [Fact]
    public async Task Organization_survives_stale_meta_save()
    {
        var id = (await transcripts.CreateAsync("a.m4a", Stream.Null, settings, Ct)).Id;
        var stale = (await transcripts.GetMetaAsync(id, Ct))!;

        await store.UpdateAsync(id, o => o with { ColorId = "c1", Note = "x" }, Ct);
        await transcripts.SaveMetaAsync(stale with { Status = JobStatus.Ready }, Ct);

        var back = await store.GetAsync(id, Ct);
        Assert.Equal("c1", back.ColorId);
        Assert.Equal("x", back.Note);
    }

    [Fact]
    public void Visible_drops_unknown_ids()
    {
        var catalog = new OrganizerCatalog([new("c1", "Önemli", "red")], [new("t1", "a"), new("t2", "b")]);

        var hidden = OrganizerStore.Visible(new RecordingOrganization("gone", ["t2", "gone", "t1"], ""), catalog);
        Assert.Null(hidden.ColorId);
        Assert.Equal(["t2", "t1"], hidden.TagIds);
        Assert.Equal("", hidden.Note);

        var kept = OrganizerStore.Visible(new RecordingOrganization("c1", ["t1"], "not"), catalog);
        Assert.Equal("c1", kept.ColorId);
        Assert.Equal(["t1"], kept.TagIds);
        Assert.Equal("not", kept.Note);
    }

    [Fact]
    public void Color_tones_keep_their_fixed_order()
        => Assert.Equal(
            ["red", "orange", "yellow", "lime", "green", "cyan", "blue", "violet", "pink", "gray"],
            ColorTones.All);
}

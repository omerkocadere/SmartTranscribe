using Microsoft.Extensions.DependencyInjection;
using SmartTranscribe.Api.Organizer;

namespace SmartTranscribe.Api.Tests;

public sealed class BulkEndpointsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string BulkOrganizeUrl = "/api/transcripts/organization/bulk";
    private const string BulkDeleteUrl = "/api/transcripts/bulk-delete";

    private readonly HttpClient client = factory.CreateClient();
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static async Task<string?> Detail(HttpResponseMessage resp) =>
        (await resp.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("detail").GetString();

    // The response body can be read only once, so tests read it into a JsonElement first.
    private static Task<JsonElement> Body(HttpResponseMessage resp) => resp.Content.ReadFromJsonAsync<JsonElement>(Ct);

    private static Guid[] IdsIn(JsonElement body, string member) => [.. body.GetProperty(member).EnumerateArray().Select(e => e.GetGuid())];

    private async Task<Guid> SeedMeta(JobStatus status = JobStatus.Ready)
    {
        var meta = await factory.Store.CreateAsync("seed.m4a", Stream.Null, new(true, TranscribeStyle.Clean, [], null), Ct);
        await factory.Store.SaveMetaAsync(meta with { Status = status }, Ct);
        return meta.Id;
    }

    private async Task<string> ColorId(string name) =>
        (await client.GetFromJsonAsync<JsonElement>("/api/organizer", Ct)).GetProperty("colors").EnumerateArray()
            .Single(c => c.GetProperty("name").GetString() == name).GetProperty("id").GetString()!;

    private async Task<string> CreateTag(string name)
    {
        var resp = await client.PostAsJsonAsync("/api/organizer/tags", new { name }, Ct);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("id").GetString()!;
    }

    private async Task Organize(Guid id, string? colorId, string[] tagIds, string note) =>
        Assert.Equal(HttpStatusCode.NoContent,
            (await client.PutAsJsonAsync($"/api/transcripts/{id}/organization", new { colorId, tagIds, note }, Ct)).StatusCode);

    private Task<HttpResponseMessage> BulkOrganize(object body) => client.PostAsJsonAsync(BulkOrganizeUrl, body, Ct);

    private Task<HttpResponseMessage> BulkDelete(params Guid[] ids) => client.PostAsJsonAsync(BulkDeleteUrl, new { ids }, Ct);

    private async Task AssertOrganization(Guid id, string? colorId, string[] tagIds, string note)
    {
        var detail = await client.GetFromJsonAsync<JsonElement>($"/api/transcripts/{id}", Ct);
        var color = detail.GetProperty("colorId");
        Assert.Equal(colorId, color.ValueKind == JsonValueKind.Null ? null : color.GetString());
        Assert.Equal(tagIds, detail.GetProperty("tagIds").EnumerateArray().Select(e => e.GetString()!));
        Assert.Equal(note, detail.GetProperty("note").GetString());
    }

    [Fact]
    public async Task Bulk_sets_color_and_adds_removes_tags()
    {
        var done = await ColorId("Yapıldı");
        var t1 = await CreateTag("Toplu-ekle");
        var t2 = await CreateTag("Toplu-çıkar");
        var t3 = await CreateTag("Toplu-kalır");
        var first = await SeedMeta();
        var second = await SeedMeta();
        var processing = await SeedMeta(JobStatus.Transcribing);
        await Organize(first, await ColorId("Önemli"), [t2, t3], "birinci not");
        await Organize(second, null, [t3], "ikinci not");
        await Organize(processing, null, [t2], "üçüncü not");
        var body = new { ids = new[] { first, second, processing }, setColor = true, colorId = done, addTagIds = new[] { t1 }, removeTagIds = new[] { t2 } };

        for (var attempt = 1; attempt <= 2; attempt++)
        {
            var resp = await BulkOrganize(body);

            Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
            var result = await Body(resp);
            Assert.Equal([first, second, processing], IdsIn(result, "updated"));
            Assert.Empty(IdsIn(result, "notFound"));
            Assert.Empty(IdsIn(result, "failed"));
            // Existing notes and unrelated tags stay; the second pass changes nothing (adding twice or removing a missing tag is no error).
            await AssertOrganization(first, done, [t3, t1], "birinci not");
            await AssertOrganization(second, done, [t3, t1], "ikinci not");
            await AssertOrganization(processing, done, [t1], "üçüncü not");
        }
    }

    [Fact]
    public async Task Bulk_without_SetColor_keeps_colors()
    {
        var important = await ColorId("Önemli");
        var tag = await CreateTag("Renk-dokunma");
        var colored = await SeedMeta();
        var plain = await SeedMeta();
        await Organize(colored, important, [], "not");

        // ColorId is ignored while SetColor is false.
        var resp = await BulkOrganize(new { ids = new[] { colored, plain }, setColor = false, colorId = await ColorId("Yapıldı"), addTagIds = new[] { tag } });

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        await AssertOrganization(colored, important, [tag], "not");
        await AssertOrganization(plain, null, [tag], "");
    }

    [Fact]
    public async Task Bulk_applies_removal_after_addition()
    {
        var tag = await CreateTag("Hem-ekle-hem-çıkar");
        var id = await SeedMeta();

        var resp = await BulkOrganize(new { ids = new[] { id }, setColor = false, addTagIds = new[] { tag }, removeTagIds = new[] { tag } });

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        await AssertOrganization(id, null, [], "");
    }

    [Fact]
    public async Task Bulk_SetColor_null_clears()
    {
        var first = await SeedMeta();
        var second = await SeedMeta();
        await Organize(first, await ColorId("Önemli"), [], "birinci");
        await Organize(second, await ColorId("Yapılacak"), [], "ikinci");

        var resp = await BulkOrganize(new { ids = new[] { first, second }, setColor = true, colorId = (string?)null });

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        await AssertOrganization(first, null, [], "birinci");
        await AssertOrganization(second, null, [], "ikinci");
    }

    [Fact]
    public async Task Bulk_reports_not_found_and_rejects_unknown_tag_atomically()
    {
        var important = await ColorId("Önemli");
        var done = await ColorId("Yapıldı");
        var known = await CreateTag("Atomik-var");
        var existing = await SeedMeta();
        var unknownRecording = Guid.NewGuid();
        await Organize(existing, important, [], "durur");

        var partial = await BulkOrganize(new { ids = new[] { unknownRecording, existing }, setColor = true, colorId = done, addTagIds = new[] { known } });
        Assert.Equal(HttpStatusCode.OK, partial.StatusCode);
        var partialResult = await Body(partial);
        Assert.Equal([existing], IdsIn(partialResult, "updated"));
        Assert.Equal([unknownRecording], IdsIn(partialResult, "notFound"));
        await AssertOrganization(existing, done, [known], "durur");

        // A catalog problem fails the whole request before any recording is touched.
        var badAdd = await BulkOrganize(new { ids = new[] { existing }, setColor = true, colorId = important, addTagIds = new[] { known, "yok" } });
        Assert.Equal(HttpStatusCode.BadRequest, badAdd.StatusCode);
        Assert.Equal("Bilinmeyen etiket.", await Detail(badAdd));

        var badRemove = await BulkOrganize(new { ids = new[] { existing }, setColor = true, colorId = important, removeTagIds = new[] { known, "yok" } });
        Assert.Equal(HttpStatusCode.BadRequest, badRemove.StatusCode);
        Assert.Equal("Bilinmeyen etiket.", await Detail(badRemove));

        var badColor = await BulkOrganize(new { ids = new[] { existing }, setColor = true, colorId = "yok", removeTagIds = new[] { known } });
        Assert.Equal(HttpStatusCode.BadRequest, badColor.StatusCode);
        Assert.Equal("Bilinmeyen renk.", await Detail(badColor));

        await AssertOrganization(existing, done, [known], "durur");
    }

    [Fact]
    public async Task Bulk_requires_a_selection()
    {
        foreach (var url in new[] { BulkOrganizeUrl, BulkDeleteUrl })
        {
            foreach (var body in new object[] { new { ids = Array.Empty<Guid>() }, new { } })
            {
                var resp = await client.PostAsJsonAsync(url, body, Ct);

                Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
                Assert.Equal("Kayıt seçilmedi.", await Detail(resp));
            }
        }
    }

    [Fact]
    public async Task Recording_deleted_while_the_bulk_request_waits_counts_as_not_found()
    {
        var tag = await CreateTag("Yarışta-silinen");
        var id = await SeedMeta();
        var organizer = factory.Services.GetRequiredService<OrganizerStore>();
        using var holding = new ManualResetEventSlim();
        using var release = new ManualResetEventSlim();

        // Holds the recording's lock like a concurrent edit would, so the bulk request is past its existence check and queued behind it.
        var holder = Task.Run(() => organizer.UpdateAsync(id, o =>
        {
            holding.Set();
            release.Wait(Ct);
            return o;
        }, Ct), Ct);
        holding.Wait(Ct);
        var bulk = BulkOrganize(new { ids = new[] { id }, setColor = false, addTagIds = new[] { tag } });
        await Task.Delay(300, Ct);

        await factory.Store.DeleteAsync(id, Ct);
        release.Set();
        await Assert.ThrowsAsync<DirectoryNotFoundException>(() => holder);

        var resp = await bulk;
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var result = await Body(resp);
        Assert.Empty(IdsIn(result, "updated"));
        Assert.Equal([id], IdsIn(result, "notFound"));
    }

    [Fact]
    public async Task Bulk_delete_skips_processing()
    {
        var ready = await SeedMeta();
        var transcribing = await SeedMeta(JobStatus.Transcribing);
        var unknown = Guid.NewGuid();

        // A repeated id is handled once.
        var resp = await BulkDelete(ready, transcribing, unknown, ready);

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var result = await Body(resp);
        Assert.Equal([ready], IdsIn(result, "deleted"));
        Assert.Equal([transcribing], IdsIn(result, "skipped"));
        Assert.Equal([unknown], IdsIn(result, "notFound"));
        Assert.Empty(IdsIn(result, "failed"));
        Assert.False(Directory.Exists(factory.Store.FolderOf(ready)));
        Assert.True(Directory.Exists(factory.Store.FolderOf(transcribing)));
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/transcripts/{ready}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/transcripts/{transcribing}", Ct)).StatusCode);
    }

    [Fact]
    public async Task Bulk_organize_reports_a_locked_recording_as_failed_and_applies_the_rest()
    {
        var tag = await CreateTag("Kilitli-organize");
        var locked = await SeedMeta();
        var free = await SeedMeta();
        await Organize(locked, null, [], "kilitli not");
        var path = Path.Combine(factory.Store.FolderOf(locked), "organize.json");

        // An exclusive handle outlasts the read retries, like antivirus or the indexer holding the file.
        HttpResponseMessage resp;
        await using (new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.None))
            resp = await BulkOrganize(new { ids = new[] { locked, free }, setColor = false, addTagIds = new[] { tag } });

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var result = await Body(resp);
        Assert.Equal([free], IdsIn(result, "updated"));
        Assert.Equal([locked], IdsIn(result, "failed"));
        Assert.Empty(IdsIn(result, "notFound"));
        await AssertOrganization(free, null, [tag], "");
        await AssertOrganization(locked, null, [], "kilitli not");
    }

    [Fact]
    public async Task Bulk_delete_reports_a_locked_recording_as_failed_and_deletes_the_rest()
    {
        var locked = await SeedMeta();
        var free = await SeedMeta();
        var lockedFile = Path.Combine(factory.Store.FolderOf(locked), "upload.m4a");

        HttpResponseMessage resp;
        await using (new FileStream(lockedFile, FileMode.Open, FileAccess.Read, FileShare.None))
            resp = await BulkDelete(locked, free);

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var result = await Body(resp);
        Assert.Equal([free], IdsIn(result, "deleted"));
        Assert.Equal([locked], IdsIn(result, "failed"));
        Assert.Empty(IdsIn(result, "skipped"));
        Assert.Empty(IdsIn(result, "notFound"));
        Assert.False(Directory.Exists(factory.Store.FolderOf(free)));
        Assert.True(Directory.Exists(factory.Store.FolderOf(locked)));
    }

    [Fact]
    public async Task Bulk_routes_leave_the_per_recording_routes_alone()
    {
        var id = await SeedMeta();
        var tag = await CreateTag("Yol-çakışması");

        await Organize(id, null, [tag], "tek");
        Assert.Equal(HttpStatusCode.OK, (await BulkOrganize(new { ids = new[] { id }, setColor = false })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/transcripts/{id}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await BulkDelete(Guid.NewGuid())).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/transcripts/{id}", Ct)).StatusCode);
    }
}

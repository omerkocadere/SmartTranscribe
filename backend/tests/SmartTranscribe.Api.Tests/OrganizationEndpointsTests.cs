namespace SmartTranscribe.Api.Tests;

public sealed class OrganizationEndpointsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private readonly HttpClient client = factory.CreateClient();
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static async Task<string?> Detail(HttpResponseMessage resp) =>
        (await resp.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("detail").GetString();

    private static string[] TagIdsOf(JsonElement summary) =>
        [.. summary.GetProperty("tagIds").EnumerateArray().Select(e => e.GetString()!)];

    private static async Task<Guid> SeedMeta(ApiFactory f, JobStatus status = JobStatus.Ready, FailureKind? kind = null)
    {
        var meta = await f.Store.CreateAsync("seed.m4a", Stream.Null, new(true, TranscribeStyle.Clean, [], null), Ct);
        await f.Store.SaveMetaAsync(meta with { Status = status, FailureKind = kind }, Ct);
        return meta.Id;
    }

    private Task<Guid> SeedMeta(JobStatus status = JobStatus.Ready, FailureKind? kind = null) => SeedMeta(factory, status, kind);

    /// <summary>The first starter color ("Önemli"); the catalog is seeded on first use and no test here deletes it.</summary>
    private async Task<string> ImportantColorId() =>
        (await client.GetFromJsonAsync<JsonElement>("/api/organizer", Ct)).GetProperty("colors")[0].GetProperty("id").GetString()!;

    private async Task<string> CreateTag(string name)
    {
        var resp = await client.PostAsJsonAsync("/api/organizer/tags", new { name }, Ct);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("id").GetString()!;
    }

    private Task<HttpResponseMessage> Put(Guid id, object body) => client.PutAsJsonAsync($"/api/transcripts/{id}/organization", body, Ct);

    private Task<JsonElement> GetDetail(Guid id) => client.GetFromJsonAsync<JsonElement>($"/api/transcripts/{id}", Ct);

    private async Task<JsonElement> FromList(Guid id, HttpClient? from = null) =>
        (await (from ?? client).GetFromJsonAsync<JsonElement>("/api/transcripts", Ct)).EnumerateArray().Single(e => e.GetProperty("id").GetGuid() == id);

    [Fact]
    public async Task Put_organization_shows_in_list_and_detail()
    {
        var id = await SeedMeta();
        var color = await ImportantColorId();
        var tag = await CreateTag("Müşteri-liste");

        var resp = await Put(id, new { colorId = color, tagIds = new[] { tag, tag }, note = "Teklif" });

        Assert.Equal(HttpStatusCode.NoContent, resp.StatusCode);
        foreach (var summary in new[] { await FromList(id), await GetDetail(id) })
        {
            Assert.Equal(color, summary.GetProperty("colorId").GetString());
            Assert.Equal([tag], TagIdsOf(summary));
            Assert.Equal("Teklif", summary.GetProperty("note").GetString());
        }
    }

    [Fact]
    public async Task Organization_accepted_while_processing_and_kept_after_worker_save_and_retry()
    {
        var id = await SeedMeta(JobStatus.Transcribing);
        var color = await ImportantColorId();
        var stale = (await factory.Store.GetMetaAsync(id, Ct))!;

        Assert.Equal(HttpStatusCode.NoContent, (await Put(id, new { colorId = color, tagIds = Array.Empty<string>(), note = "İşlenirken yazıldı" })).StatusCode);
        await factory.Store.SaveMetaAsync(stale with { Status = JobStatus.Failed, FailureKind = FailureKind.Transient }, Ct);
        Assert.Equal(HttpStatusCode.Accepted, (await client.PostAsJsonAsync($"/api/transcripts/{id}/retry", new { mode = "same" }, Ct)).StatusCode);

        var detail = await GetDetail(id);
        Assert.Equal(color, detail.GetProperty("colorId").GetString());
        Assert.Equal("İşlenirken yazıldı", detail.GetProperty("note").GetString());
    }

    [Fact]
    public async Task Deleted_color_and_tag_disappear_from_recordings()
    {
        var id = await SeedMeta();
        var colorResp = await client.PostAsJsonAsync("/api/organizer/colors", new { name = "Geçici", tone = "gray" }, Ct);
        Assert.Equal(HttpStatusCode.Created, colorResp.StatusCode);
        var color = (await colorResp.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("id").GetString()!;
        var tag = await CreateTag("Geçici-etiket");
        Assert.Equal(HttpStatusCode.NoContent, (await Put(id, new { colorId = color, tagIds = new[] { tag }, note = "kalır" })).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/organizer/colors/{color}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/organizer/tags/{tag}", Ct)).StatusCode);

        foreach (var summary in new[] { await FromList(id), await GetDetail(id) })
        {
            Assert.Equal(JsonValueKind.Null, summary.GetProperty("colorId").ValueKind);
            Assert.Empty(TagIdsOf(summary));
            Assert.Equal("kalır", summary.GetProperty("note").GetString());
        }
    }

    [Fact]
    public async Task Put_organization_validates()
    {
        var id = await SeedMeta();
        var color = await ImportantColorId();
        var tag = await CreateTag("Doğrulama");

        var unknownColor = await Put(id, new { colorId = "yok", tagIds = Array.Empty<string>(), note = "" });
        Assert.Equal(HttpStatusCode.BadRequest, unknownColor.StatusCode);
        Assert.Equal("Bilinmeyen renk.", await Detail(unknownColor));

        var unknownTag = await Put(id, new { colorId = color, tagIds = new[] { tag, "yok" }, note = "" });
        Assert.Equal(HttpStatusCode.BadRequest, unknownTag.StatusCode);
        Assert.Equal("Bilinmeyen etiket.", await Detail(unknownTag));

        var tooLong = await Put(id, new { colorId = color, tagIds = new[] { tag }, note = new string('a', 2001) });
        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);
        Assert.Equal("Not en fazla 2000 karakter olabilir.", await Detail(tooLong));

        var unknownRecording = await Put(Guid.NewGuid(), new { colorId = color, tagIds = new[] { tag }, note = "" });
        Assert.Equal(HttpStatusCode.NotFound, unknownRecording.StatusCode);

        // Rejected requests change nothing, and a note of exactly 2000 characters is fine.
        Assert.Equal(JsonValueKind.Null, (await GetDetail(id)).GetProperty("colorId").ValueKind);
        Assert.Equal(HttpStatusCode.NoContent, (await Put(id, new { colorId = color, tagIds = new[] { tag }, note = new string('a', 2000) })).StatusCode);
    }

    [Fact]
    public async Task Put_organization_replaces_everything_and_missing_members_mean_nothing()
    {
        var id = await SeedMeta();
        var tag = await CreateTag("Silinecek-değer");
        await Put(id, new { colorId = await ImportantColorId(), tagIds = new[] { tag }, note = "eski" });

        var resp = await client.PutAsJsonAsync($"/api/transcripts/{id}/organization", new { }, Ct);

        Assert.Equal(HttpStatusCode.NoContent, resp.StatusCode);
        var detail = await GetDetail(id);
        Assert.Equal(JsonValueKind.Null, detail.GetProperty("colorId").ValueKind);
        Assert.Empty(TagIdsOf(detail));
        Assert.Equal("", detail.GetProperty("note").GetString());
    }

    [Fact]
    public async Task Recordings_without_organize_file_are_empty()
    {
        var id = await SeedMeta();

        foreach (var summary in new[] { await FromList(id), await GetDetail(id) })
        {
            Assert.Equal(JsonValueKind.Null, summary.GetProperty("colorId").ValueKind);
            Assert.Empty(TagIdsOf(summary));
            Assert.Equal("", summary.GetProperty("note").GetString());
        }

        var upload = await client.PostAsync("/api/transcripts", ApiFactory.Multipart("Yeni.m4a", await TestAudio.BytesAsync(TimeSpan.FromSeconds(1))), Ct);
        var uploaded = await upload.Content.ReadFromJsonAsync<JsonElement>(Ct);
        Assert.Equal(JsonValueKind.Null, uploaded.GetProperty("colorId").ValueKind);
        Assert.Empty(TagIdsOf(uploaded));
        Assert.Equal("", uploaded.GetProperty("note").GetString());
    }

    [Fact]
    public async Task Corrupt_organize_file_reads_as_empty_and_can_be_overwritten()
    {
        var broken = await SeedMeta();
        var healthy = await SeedMeta();
        var color = await ImportantColorId();
        await Put(healthy, new { colorId = color, tagIds = Array.Empty<string>(), note = "sağlam" });
        await File.WriteAllTextAsync(Path.Combine(factory.Store.FolderOf(broken), "organize.json"), "{ bu json değil", Ct);

        var list = await client.GetAsync("/api/transcripts", Ct);
        Assert.Equal(HttpStatusCode.OK, list.StatusCode);
        var detail = await client.GetAsync($"/api/transcripts/{broken}", Ct);
        Assert.Equal(HttpStatusCode.OK, detail.StatusCode);

        var brokenSummary = await FromList(broken);
        Assert.Equal(JsonValueKind.Null, brokenSummary.GetProperty("colorId").ValueKind);
        Assert.Empty(TagIdsOf(brokenSummary));
        Assert.Equal("", brokenSummary.GetProperty("note").GetString());
        Assert.Equal("sağlam", (await FromList(healthy)).GetProperty("note").GetString());

        Assert.Equal(HttpStatusCode.NoContent, (await Put(broken, new { colorId = color, tagIds = Array.Empty<string>(), note = "onarıldı" })).StatusCode);
        Assert.Equal("onarıldı", (await GetDetail(broken)).GetProperty("note").GetString());
    }

    [Fact]
    public async Task Organize_file_missing_members_reads_as_empty_lists()
    {
        var id = await SeedMeta();
        var color = await ImportantColorId();
        await File.WriteAllTextAsync(Path.Combine(factory.Store.FolderOf(id), "organize.json"), $$"""{ "colorId": "{{color}}" }""", Ct);

        var list = await client.GetAsync("/api/transcripts", Ct);
        Assert.Equal(HttpStatusCode.OK, list.StatusCode);

        foreach (var summary in new[] { await FromList(id), await GetDetail(id) })
        {
            Assert.Equal(color, summary.GetProperty("colorId").GetString());
            Assert.Empty(TagIdsOf(summary));
            Assert.Equal("", summary.GetProperty("note").GetString());
        }
    }

    [Fact]
    public async Task Corrupt_catalog_hides_colors_and_tags_but_lists_still_work()
    {
        using var fresh = new ApiFactory();
        var http = fresh.CreateClient();
        var color = (await http.GetFromJsonAsync<JsonElement>("/api/organizer", Ct)).GetProperty("colors")[0].GetProperty("id").GetString()!;
        var id = await SeedMeta(fresh);
        Assert.Equal(HttpStatusCode.NoContent,
            (await http.PutAsJsonAsync($"/api/transcripts/{id}/organization", new { colorId = color, tagIds = Array.Empty<string>(), note = "Not kalır" }, Ct)).StatusCode);
        await File.WriteAllTextAsync(Path.Combine(fresh.Root, "organizer.json"), "{ bu json değil", Ct);

        var list = await http.GetAsync("/api/transcripts", Ct);
        Assert.Equal(HttpStatusCode.OK, list.StatusCode);
        var detail = await http.GetAsync($"/api/transcripts/{id}", Ct);
        Assert.Equal(HttpStatusCode.OK, detail.StatusCode);

        var summary = await FromList(id, http);
        Assert.Equal(JsonValueKind.Null, summary.GetProperty("colorId").ValueKind);
        Assert.Empty(TagIdsOf(summary));
        Assert.Equal("Not kalır", summary.GetProperty("note").GetString());
    }
}

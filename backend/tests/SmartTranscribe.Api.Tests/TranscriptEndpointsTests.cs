namespace SmartTranscribe.Api.Tests;

public sealed class TranscriptEndpointsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private readonly HttpClient client = factory.CreateClient();
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private async Task<JsonElement> PollUntil(Guid id, string status)
    {
        for (var i = 0; i < 100; i++)
        {
            var detail = await client.GetFromJsonAsync<JsonElement>($"/api/transcripts/{id}", Ct);
            var current = detail.GetProperty("status").GetString();
            if (current == status) return detail;
            if (current == "failed") Assert.Fail($"Job failed: {detail.GetProperty("errorMessage")}");
            await Task.Delay(100, Ct);
        }
        throw new TimeoutException($"Job {id} never reached {status}");
    }

    private async Task<Guid> ReadyJob(string fileName = "Eli 3.m4a")
    {
        var resp = await client.PostAsync("/api/transcripts", ApiFactory.Multipart(fileName, await TestAudio.BytesAsync(TimeSpan.FromSeconds(2))), Ct);
        var id = (await resp.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("id").GetGuid();
        await PollUntil(id, "ready");
        return id;
    }

    private async Task<Guid> SeedMeta(JobStatus status, FailureKind? kind = null)
    {
        var meta = await factory.Store.CreateAsync("seed.m4a", Stream.Null, new(true, TranscribeStyle.Clean, [], null), Ct);
        await factory.Store.SaveMetaAsync(meta with { Status = status, FailureKind = kind }, Ct);
        return meta.Id;
    }

    private async Task<TranscriptDocument> GetDocument(Guid id) =>
        (await client.GetFromJsonAsync<JsonElement>($"/api/transcripts/{id}", Ct)).GetProperty("document").Deserialize<TranscriptDocument>(AppJson.Options)!;

    [Fact]
    public async Task Upload_returns_202_and_job_reaches_ready_with_fake_client()
    {
        var resp = await client.PostAsync("/api/transcripts",
            ApiFactory.Multipart("Eli 3.m4a", await TestAudio.BytesAsync(TimeSpan.FromSeconds(3)), phrases: "Ünal Bey, Eli\nKuyumSmart,  ,"), Ct);
        Assert.Equal(HttpStatusCode.Accepted, resp.StatusCode);
        var s = await resp.Content.ReadFromJsonAsync<JsonElement>(Ct);
        var id = s.GetProperty("id").GetGuid();
        Assert.Equal("Eli 3", s.GetProperty("name").GetString());
        Assert.Equal("queued", s.GetProperty("status").GetString());
        Assert.Equal(["Ünal Bey", "Eli", "KuyumSmart"], s.GetProperty("settings").GetProperty("phrases").EnumerateArray().Select(e => e.GetString()));

        var detail = await PollUntil(id, "ready");
        Assert.True(detail.GetProperty("document").GetProperty("blocks").GetArrayLength() > 0);
        Assert.Equal($"/api/transcripts/{id}/audio", detail.GetProperty("audioUrl").GetString());
        Assert.True(detail.GetProperty("estimatedCostUsd").GetDecimal() > 0);
    }

    [Fact]
    public async Task Upload_without_file_returns_400()
    {
        var content = new MultipartFormDataContent { { new StringContent("true"), "diarization" } };
        var resp = await client.PostAsync("/api/transcripts", content, Ct);
        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }

    [Fact]
    public async Task Upload_of_unreadable_file_returns_422_and_keeps_nothing()
    {
        var before = Directory.Exists(Path.Combine(factory.Root, "transcripts"))
            ? Directory.GetDirectories(Path.Combine(factory.Root, "transcripts")).Length
            : 0;

        var resp = await client.PostAsync("/api/transcripts", ApiFactory.Multipart("bozuk.m4a", "bu bir ses dosyası değil"u8.ToArray()), Ct);

        Assert.Equal(HttpStatusCode.UnprocessableEntity, resp.StatusCode);
        Assert.Contains("okunamadı", (await resp.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("detail").GetString());
        Assert.Equal(before, Directory.GetDirectories(Path.Combine(factory.Root, "transcripts")).Length);
    }

    [Fact]
    public async Task List_returns_newest_first()
    {
        var older = await SeedMeta(JobStatus.Ready);
        await Task.Delay(10, Ct);
        var newer = await SeedMeta(JobStatus.Ready);
        var list = await client.GetFromJsonAsync<JsonElement>("/api/transcripts", Ct);
        var ids = list.EnumerateArray().Select(e => e.GetProperty("id").GetGuid()).ToList();
        Assert.True(ids.IndexOf(newer) < ids.IndexOf(older));
    }

    [Fact]
    public async Task Get_unknown_returns_404()
        => Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/transcripts/{Guid.NewGuid()}", Ct)).StatusCode);

    [Fact]
    public async Task Update_document_renames_speaker_and_reassigns_block()
    {
        var id = await ReadyJob();
        var doc = await GetDocument(id);
        var body = new
        {
            speakers = new Dictionary<string, string> { ["S1"] = "Ünal Bey", ["S2"] = "Eli" },
            blocks = new[] { new { id = "b00001", speakerKey = "S2", text = "Düzeltildi." } },
        };
        var resp = await client.PutAsJsonAsync($"/api/transcripts/{id}/document", body, Ct);
        Assert.Equal(HttpStatusCode.NoContent, resp.StatusCode);

        var after = await GetDocument(id);
        Assert.Equal("S2", after.Blocks[0].SpeakerKey);
        Assert.Equal("Düzeltildi.", after.Blocks[0].Text);
        Assert.Equal("Ünal Bey", after.Speakers["S1"]);
        Assert.Equal(doc.Blocks[0].StartMs, after.Blocks[0].StartMs);
        Assert.Equal(doc.Blocks.Count, after.Blocks.Count);
    }

    [Fact]
    public async Task Update_document_rejects_unknown_speaker_key()
    {
        var id = await ReadyJob();
        var body = new { speakers = new Dictionary<string, string>(), blocks = new[] { new { id = "b00001", speakerKey = "S9", text = "x" } } };
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync($"/api/transcripts/{id}/document", body, Ct)).StatusCode);
    }

    [Fact]
    public async Task Update_document_rejects_blank_speaker_name()
    {
        var id = await ReadyJob();
        var body = new { speakers = new Dictionary<string, string> { ["S1"] = "  " }, blocks = Array.Empty<object>() };
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync($"/api/transcripts/{id}/document", body, Ct)).StatusCode);
    }

    [Fact]
    public async Task Update_document_returns_409_when_not_ready()
    {
        var id = await SeedMeta(JobStatus.Transcribing);
        var body = new { speakers = new Dictionary<string, string>(), blocks = Array.Empty<object>() };
        Assert.Equal(HttpStatusCode.Conflict, (await client.PutAsJsonAsync($"/api/transcripts/{id}/document", body, Ct)).StatusCode);
    }

    [Fact]
    public async Task Retry_chunked_sets_30_minute_chunks_and_requeues()
    {
        var id = await SeedMeta(JobStatus.Failed, FailureKind.DiarizationFailed);
        var resp = await client.PostAsJsonAsync($"/api/transcripts/{id}/retry", new { mode = "chunked" }, Ct);
        Assert.Equal(HttpStatusCode.Accepted, resp.StatusCode);
        var s = await resp.Content.ReadFromJsonAsync<JsonElement>(Ct);
        Assert.Equal(30, s.GetProperty("settings").GetProperty("chunkMinutes").GetInt32());
        Assert.True(s.GetProperty("settings").GetProperty("diarization").GetBoolean());
        Assert.Equal("queued", s.GetProperty("status").GetString());
        Assert.Equal(JsonValueKind.Null, s.GetProperty("failureKind").ValueKind);
    }

    [Fact]
    public async Task Retry_no_diarization_turns_diarization_off()
    {
        var id = await SeedMeta(JobStatus.Failed, FailureKind.DiarizationFailed);
        var s = await (await client.PostAsJsonAsync($"/api/transcripts/{id}/retry", new { mode = "noDiarization" }, Ct)).Content.ReadFromJsonAsync<JsonElement>(Ct);
        Assert.False(s.GetProperty("settings").GetProperty("diarization").GetBoolean());
        Assert.Equal(JsonValueKind.Null, s.GetProperty("settings").GetProperty("chunkMinutes").ValueKind);
    }

    [Fact]
    public async Task Retry_on_ready_removes_document_and_reprocesses()
    {
        var id = await ReadyJob();
        var resp = await client.PostAsJsonAsync($"/api/transcripts/{id}/retry", new { mode = "same" }, Ct);
        Assert.Equal(HttpStatusCode.Accepted, resp.StatusCode);
        var detail = await PollUntil(id, "ready");
        Assert.True(detail.GetProperty("document").GetProperty("blocks").GetArrayLength() > 0);
    }

    [Fact]
    public async Task Retry_while_processing_returns_409()
    {
        var id = await SeedMeta(JobStatus.Converting);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync($"/api/transcripts/{id}/retry", new { mode = "same" }, Ct)).StatusCode);
    }

    [Fact]
    public async Task Audio_supports_range_requests()
    {
        var id = await ReadyJob();
        var req = new HttpRequestMessage(HttpMethod.Get, $"/api/transcripts/{id}/audio");
        req.Headers.Range = new System.Net.Http.Headers.RangeHeaderValue(0, 99);
        var resp = await client.SendAsync(req, Ct);
        Assert.Equal(HttpStatusCode.PartialContent, resp.StatusCode);
        Assert.Equal("audio/flac", resp.Content.Headers.ContentType!.MediaType);
    }

    [Fact]
    public async Task Delete_removes_folder()
    {
        var id = await SeedMeta(JobStatus.Ready);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/transcripts/{id}", Ct)).StatusCode);
        Assert.False(Directory.Exists(factory.Store.FolderOf(id)));
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/transcripts/{id}", Ct)).StatusCode);
    }

    [Fact]
    public async Task Export_sets_utf8_filename()
    {
        var id = await ReadyJob("Ünal Bey görüşme.m4a");
        var resp = await client.GetAsync($"/api/transcripts/{id}/export?format=txt", Ct);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        Assert.Contains("filename*=UTF-8''%C3%9Cnal%20Bey%20g%C3%B6r%C3%BC%C5%9Fme.txt", resp.Content.Headers.ContentDisposition!.ToString());
        var bytes = await resp.Content.ReadAsByteArrayAsync(Ct);
        Assert.Equal([0xEF, 0xBB, 0xBF], bytes[..3]);
    }

    [Fact]
    public async Task Export_docx_has_word_content_type()
    {
        var id = await ReadyJob();
        var resp = await client.GetAsync($"/api/transcripts/{id}/export?format=docx", Ct);
        Assert.Equal("application/vnd.openxmlformats-officedocument.wordprocessingml.document", resp.Content.Headers.ContentType!.MediaType);
    }

    [Fact]
    public async Task Export_unknown_format_returns_400()
    {
        var id = await ReadyJob();
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync($"/api/transcripts/{id}/export?format=pdf", Ct)).StatusCode);
    }

    [Fact]
    public async Task Export_not_ready_returns_409()
    {
        var id = await SeedMeta(JobStatus.Transcribing);
        Assert.Equal(HttpStatusCode.Conflict, (await client.GetAsync($"/api/transcripts/{id}/export?format=txt", Ct)).StatusCode);
    }

    [Fact]
    public async Task Delete_while_processing_returns_409()
    {
        var id = await SeedMeta(JobStatus.Transcribing);
        Assert.Equal(HttpStatusCode.Conflict, (await client.DeleteAsync($"/api/transcripts/{id}", Ct)).StatusCode);
    }
}

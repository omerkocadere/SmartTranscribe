namespace SmartTranscribe.Api.Tests;

public sealed class AzureTranscriptionClientTests : IDisposable
{
    private readonly string dir = Directory.CreateTempSubdirectory("st-azure-").FullName;
    private readonly string audioPath;
    private readonly FakeHttpHandler handler = new();
    private readonly AzureTranscriptionClient client;
    private readonly TranscriptionSettings settings = new(true, TranscribeStyle.Clean, ["Ünal Bey"], null);
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public AzureTranscriptionClientTests()
    {
        audioPath = Path.Combine(dir, "audio.flac");
        File.WriteAllBytes(audioPath, [1, 2, 3, 4]);
        var azure = Microsoft.Extensions.Options.Options.Create(new AzureSpeechOptions { Endpoint = "https://test.cognitiveservices.azure.com/", Key = "test-key" });
        var transcription = Microsoft.Extensions.Options.Options.Create(new TranscriptionOptions { RetryBaseDelay = TimeSpan.Zero });
        client = new AzureTranscriptionClient(new HttpClient(handler), azure, transcription);
    }

    public void Dispose() => Directory.Delete(dir, true);

    [Fact]
    public async Task Sends_multipart_with_key_header_and_parses_phrases()
    {
        handler.Enqueue(HttpStatusCode.OK, """{"durationMilliseconds":4000,"phrases":[{"offsetMilliseconds":40,"durationMilliseconds":900,"text":"Merhaba.","speaker":1,"confidence":0.9}]}""");
        var (result, raw) = await client.TranscribeAsync(audioPath, settings, Ct);
        var req = Assert.Single(handler.Requests);
        Assert.Equal("test.cognitiveservices.azure.com", req.RequestUri!.Host);
        Assert.Equal("/speechtotext/transcriptions:transcribe", req.RequestUri.AbsolutePath);
        Assert.Equal("api-version=2025-10-15", req.RequestUri.Query.TrimStart('?'));
        Assert.Equal("test-key", req.Headers.GetValues("Ocp-Apim-Subscription-Key").Single());
        Assert.Equal(["audio", "definition"], handler.MultipartPartNames[0]);
        Assert.Contains("MAI-Transcribe-2", handler.Definitions[0]);
        Assert.Equal(new AzurePhrase(40, 900, "Merhaba.", 1, 0.9), Assert.Single(result.Phrases));
        Assert.Equal(4000, result.DurationMilliseconds);
        Assert.Contains("\"Merhaba.\"", raw);
    }

    [Fact]
    public async Task Retries_transient_twice_then_throws_transient()
    {
        handler.Enqueue(HttpStatusCode.TooManyRequests, "");
        handler.Enqueue(HttpStatusCode.BadGateway, "");
        handler.Enqueue(HttpStatusCode.ServiceUnavailable, "{}");
        var ex = await Assert.ThrowsAsync<TranscriptionException>(() => client.TranscribeAsync(audioPath, settings, Ct));
        Assert.Equal(FailureKind.Transient, ex.Kind);
        Assert.Equal(3, handler.Requests.Count);
    }

    [Fact]
    public async Task Transient_then_success_returns_result()
    {
        handler.Enqueue(HttpStatusCode.TooManyRequests, "");
        handler.Enqueue(HttpStatusCode.OK, """{"durationMilliseconds":1,"phrases":[]}""");
        var (r, _) = await client.TranscribeAsync(audioPath, settings, Ct);
        Assert.Empty(r.Phrases);
        Assert.Equal(2, handler.Requests.Count);
    }

    [Fact]
    public async Task Diarization_failure_is_not_retried()
    {
        handler.Enqueue(HttpStatusCode.ServiceUnavailable, """{"error":{"code":"diarization_unavailable"}}""");
        var ex = await Assert.ThrowsAsync<TranscriptionException>(() => client.TranscribeAsync(audioPath, settings, Ct));
        Assert.Equal(FailureKind.DiarizationFailed, ex.Kind);
        Assert.Single(handler.Requests);
        Assert.Equal("Kişi ayrımı bu kayıtta başarısız oldu.", ex.UserMessage);
    }

    [Fact]
    public async Task Bad_request_is_permanent_with_azure_detail()
    {
        handler.Enqueue(HttpStatusCode.BadRequest, """{"error":{"code":"InvalidArgument","message":"Bad locale"}}""");
        var ex = await Assert.ThrowsAsync<TranscriptionException>(() => client.TranscribeAsync(audioPath, settings, Ct));
        Assert.Equal(FailureKind.Permanent, ex.Kind);
        Assert.Equal("Azure isteği reddetti: Bad locale", ex.UserMessage);
    }
}

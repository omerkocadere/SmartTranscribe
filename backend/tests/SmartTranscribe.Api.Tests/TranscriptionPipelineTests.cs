using Microsoft.Extensions.Logging.Abstractions;
using SmartTranscribe.Api.Jobs;

namespace SmartTranscribe.Api.Tests;

public sealed class TranscriptionPipelineTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("st-pipe-").FullName;
    private readonly TranscriptStore store;
    private readonly FakeAudioTools fakeAudio = new();
    private readonly FakeTranscriber fakeClient = new();
    private readonly AzureSpeechOptions azureOptions = new() { Endpoint = "https://x", Key = "k" };
    private readonly TranscriptionPipeline pipeline;
    private readonly TranscriptionSettings settings = new(true, TranscribeStyle.Clean, [], null);
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public TranscriptionPipelineTests()
    {
        store = new TranscriptStore(root);
        pipeline = new TranscriptionPipeline(
            store, fakeAudio, fakeClient,
            Microsoft.Extensions.Options.Options.Create(azureOptions),
            Microsoft.Extensions.Options.Options.Create(new TranscriptionOptions()),
            NullLogger<TranscriptionPipeline>.Instance);
    }

    public void Dispose() => Directory.Delete(root, true);

    private async Task<Guid> CreateJob(TranscriptionSettings? s = null) =>
        (await store.CreateAsync("Eli 3.m4a", new MemoryStream([9, 9]), s ?? settings, Ct)).Id;

    [Fact]
    public async Task Happy_path_converts_transcribes_and_marks_ready()
    {
        fakeAudio.Duration = TimeSpan.FromMinutes(6);
        var id = await CreateJob();
        await pipeline.RunAsync(id, Ct);

        var m = (await store.GetMetaAsync(id, Ct))!;
        Assert.Equal(JobStatus.Ready, m.Status);
        Assert.Equal(0.01m, m.EstimatedCostUsd);
        Assert.Equal(360, m.DurationSeconds);
        Assert.Null(m.UploadFileName);
        Assert.Equal("audio.flac", m.AudioFileName);
        Assert.Equal((1, 1), (m.PartsTotal, m.PartsDone));
        Assert.Empty(Directory.GetFiles(store.FolderOf(id), "upload*"));
        Assert.Equal(2, (await store.GetDocumentAsync(id, Ct))!.Speakers.Count);
        Assert.NotNull(await store.ReadRawPartAsync(id, 1, Ct));
    }

    [Fact]
    public async Task Corrupt_upload_fails_with_conversion_kind_and_removes_upload()
    {
        fakeAudio.ThrowOnProbe = true;
        var id = await CreateJob();
        await pipeline.RunAsync(id, Ct);

        var m = (await store.GetMetaAsync(id, Ct))!;
        Assert.Equal((JobStatus.Failed, FailureKind.Conversion), (m.Status, m.FailureKind));
        Assert.Equal("Ses dosyası okunamadı. Dosya bozuk ya da desteklenmeyen bir formatta olabilir.", m.ErrorMessage);
        Assert.Null(m.UploadFileName);
        Assert.Empty(Directory.GetFiles(store.FolderOf(id), "upload*"));
        Assert.Equal(0, fakeClient.Calls);
    }

    [Fact]
    public async Task Diarization_failure_marks_failed_with_turkish_message()
    {
        fakeClient.Throws(new TranscriptionException(FailureKind.DiarizationFailed, FailureMessages.For(FailureKind.DiarizationFailed)));
        var id = await CreateJob();
        await pipeline.RunAsync(id, Ct);

        var m = (await store.GetMetaAsync(id, Ct))!;
        Assert.Equal((JobStatus.Failed, FailureKind.DiarizationFailed), (m.Status, m.FailureKind));
        Assert.Equal("Kişi ayrımı bu kayıtta başarısız oldu.", m.ErrorMessage);
    }

    [Fact]
    public async Task Unexpected_error_is_permanent_failure()
    {
        fakeClient.Throws(new InvalidOperationException("boom"));
        var id = await CreateJob();
        await pipeline.RunAsync(id, Ct);

        var m = (await store.GetMetaAsync(id, Ct))!;
        Assert.Equal((JobStatus.Failed, FailureKind.Permanent), (m.Status, m.FailureKind));
        Assert.Equal("Azure isteği reddetti: boom", m.ErrorMessage);
    }

    [Fact]
    public async Task Not_configured_fails_without_calling_azure()
    {
        azureOptions.Key = "";
        var id = await CreateJob();
        await pipeline.RunAsync(id, Ct);

        Assert.Equal(FailureKind.NotConfigured, (await store.GetMetaAsync(id, Ct))!.FailureKind);
        Assert.Equal(0, fakeClient.Calls);
    }

    [Fact]
    public async Task Multi_part_sends_extracted_chunks_and_cleans_temp_files()
    {
        fakeAudio.Duration = TimeSpan.FromMinutes(65);
        var id = await CreateJob(settings with { ChunkMinutes = 30 });
        await pipeline.RunAsync(id, Ct);

        var m = (await store.GetMetaAsync(id, Ct))!;
        Assert.Equal(JobStatus.Ready, m.Status);
        Assert.Equal((3, 3), (m.PartsTotal, m.PartsDone));
        Assert.StartsWith("fixed30", m.ChunkPlanSignature);
        Assert.Equal([TimeSpan.Zero, TimeSpan.FromMinutes(30), TimeSpan.FromMinutes(60)], fakeAudio.Extracted.Select(e => e.Start));
        Assert.Empty(Directory.GetFiles(store.FolderOf(id), "part-*"));
        Assert.Contains((await store.GetDocumentAsync(id, Ct))!.Warnings, w => w.Code == "splitIntoParts");
    }

    [Fact]
    public async Task Resume_skips_parts_already_on_disk()
    {
        fakeAudio.Duration = TimeSpan.FromMinutes(65);
        var id = await CreateJob(settings with { ChunkMinutes = 30 });
        fakeClient.ThrowOnCall(2, new TranscriptionException(FailureKind.Transient, "x"));
        await pipeline.RunAsync(id, Ct);
        Assert.Equal(JobStatus.Failed, (await store.GetMetaAsync(id, Ct))!.Status);

        fakeClient.Reset();
        await pipeline.RunAsync(id, Ct);
        Assert.Equal(JobStatus.Ready, (await store.GetMetaAsync(id, Ct))!.Status);
        Assert.Equal(2, fakeClient.Calls); // parts 2 and 3 only
    }

    [Fact]
    public async Task Shutdown_during_conversion_keeps_upload_so_recovery_can_finish()
    {
        var id = await CreateJob();
        using var shutdown = new CancellationTokenSource();
        fakeAudio.OnConvert = () =>
        {
            shutdown.Cancel();
            throw new OperationCanceledException(shutdown.Token);
        };

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => pipeline.RunAsync(id, shutdown.Token));
        Assert.Single(Directory.GetFiles(store.FolderOf(id), "upload*"));

        fakeAudio.OnConvert = null;
        await pipeline.RunAsync(id, Ct);
        Assert.Equal(JobStatus.Ready, (await store.GetMetaAsync(id, Ct))!.Status);
    }

    [Fact]
    public async Task Retry_without_diarization_calls_azure_again_instead_of_reusing_diarized_result()
    {
        var id = await CreateJob();
        await pipeline.RunAsync(id, Ct);
        var meta = (await store.GetMetaAsync(id, Ct))!;
        await store.SaveMetaAsync(meta with { Settings = meta.Settings with { Diarization = false }, Status = JobStatus.Queued }, Ct);

        fakeClient.Reset();
        await pipeline.RunAsync(id, Ct);

        Assert.Equal(1, fakeClient.Calls);
    }

    [Fact]
    public async Task Changing_plan_discards_old_raw_parts()
    {
        fakeAudio.Duration = TimeSpan.FromMinutes(65);
        var id = await CreateJob();
        await pipeline.RunAsync(id, Ct);
        Assert.StartsWith("single", (await store.GetMetaAsync(id, Ct))!.ChunkPlanSignature);

        var meta = (await store.GetMetaAsync(id, Ct))!;
        await store.SaveMetaAsync(meta with { Settings = meta.Settings with { ChunkMinutes = 30 }, Status = JobStatus.Queued }, Ct);
        fakeClient.Reset();
        await pipeline.RunAsync(id, Ct);

        var m = (await store.GetMetaAsync(id, Ct))!;
        Assert.Equal(3, fakeClient.Calls);
        Assert.StartsWith("fixed30", m.ChunkPlanSignature);
    }
}

using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SmartTranscribe.Api.Jobs;

namespace SmartTranscribe.Api.Tests;

public sealed class TranscriptionWorkerTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("st-worker-").FullName;
    private readonly TranscriptStore store;
    private readonly TranscriptionQueue queue = new();
    private readonly TranscriptionWorker worker;
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public TranscriptionWorkerTests()
    {
        store = new TranscriptStore(root);
        var services = new ServiceCollection().BuildServiceProvider();
        worker = new TranscriptionWorker(services.GetRequiredService<IServiceScopeFactory>(), queue, store, NullLogger<TranscriptionWorker>.Instance);
    }

    public void Dispose() => Directory.Delete(root, true);

    private async Task<Guid> SeedMeta(JobStatus status)
    {
        var meta = await store.CreateAsync("a.m4a", Stream.Null, new(true, TranscribeStyle.Clean, [], null), Ct);
        await store.SaveMetaAsync(meta with { Status = status }, Ct);
        await Task.Delay(5, Ct); // distinct CreatedAt ordering
        return meta.Id;
    }

    [Fact]
    public async Task Recovery_requeues_unfinished_jobs()
    {
        var a = await SeedMeta(JobStatus.Transcribing);
        var b = await SeedMeta(JobStatus.Ready);
        var c = await SeedMeta(JobStatus.Queued);
        var d = await SeedMeta(JobStatus.Failed);

        await worker.RecoverAsync(Ct);

        var requeued = new List<Guid>();
        while (queue.TryRead(out var id)) requeued.Add(id);
        Assert.Equal([a, c], requeued);
        Assert.Equal(JobStatus.Queued, (await store.GetMetaAsync(a, Ct))!.Status);
        Assert.Equal(JobStatus.Ready, (await store.GetMetaAsync(b, Ct))!.Status);
        Assert.Equal(JobStatus.Failed, (await store.GetMetaAsync(d, Ct))!.Status);
    }
}

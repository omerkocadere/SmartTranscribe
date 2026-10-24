using SmartTranscribe.Api.Transcripts;

namespace SmartTranscribe.Api.Jobs;

/// <summary>Runs queued jobs one at a time and re-queues work a restart interrupted.</summary>
public sealed class TranscriptionWorker(
    IServiceScopeFactory scopes,
    TranscriptionQueue queue,
    TranscriptStore store,
    ILogger<TranscriptionWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await RecoverAsync(stoppingToken);

        await foreach (var id in queue.ReadAllAsync(stoppingToken))
        {
            try
            {
                using var scope = scopes.CreateScope();
                await scope.ServiceProvider.GetRequiredService<TranscriptionPipeline>().RunAsync(id, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                // The pipeline records its own failures; this only keeps the loop alive.
                logger.LogError(ex, "Worker failed on transcription {Id}", id);
            }
        }
    }

    internal async Task RecoverAsync(CancellationToken ct)
    {
        var unfinished = (await store.ListAsync(ct))
            .Where(m => m.Status is JobStatus.Queued or JobStatus.Converting or JobStatus.Transcribing)
            .OrderBy(m => m.CreatedAt);
        foreach (var meta in unfinished)
        {
            if (meta.Status != JobStatus.Queued)
                await store.SaveMetaAsync(meta with { Status = JobStatus.Queued }, ct);
            queue.Enqueue(meta.Id);
        }
    }
}

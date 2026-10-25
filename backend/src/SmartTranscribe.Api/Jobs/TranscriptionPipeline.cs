using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using SmartTranscribe.Api.Audio;
using SmartTranscribe.Api.Azure;
using SmartTranscribe.Api.Options;
using SmartTranscribe.Api.Transcripts;

namespace SmartTranscribe.Api.Jobs;

/// <summary>Takes one job from upload to finished transcript; every outcome ends up in meta.json.</summary>
public sealed class TranscriptionPipeline(
    TranscriptStore store,
    IAudioTools audio,
    ITranscriptionClient client,
    IOptions<AzureSpeechOptions> azureOptions,
    IOptions<TranscriptionOptions> transcriptionOptions,
    ILogger<TranscriptionPipeline> logger)
{
    public async Task RunAsync(Guid id, CancellationToken ct)
    {
        var meta = await store.GetMetaAsync(id, ct);
        if (meta is null) return;

        try
        {
            if (await ConvertAsync(meta, ct) is not { } converted) return;
            meta = converted;

            if (!azureOptions.Value.IsConfigured)
            {
                await FailAsync(meta, FailureKind.NotConfigured, FailureMessages.For(FailureKind.NotConfigured), ct);
                return;
            }

            await TranscribeAsync(meta, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // Shutting down: meta stays as it is and startup recovery queues the job again.
            throw;
        }
        catch (TranscriptionException ex)
        {
            await FailAsync(await CurrentAsync(id, meta, ct), ex.Kind, ex.UserMessage, ct);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Transcription {Id} failed unexpectedly", id);
            await FailAsync(await CurrentAsync(id, meta, ct), FailureKind.Permanent, FailureMessages.For(FailureKind.Permanent, ex.Message), ct);
        }
    }

    /// <returns>The converted job, or null when conversion failed (the failure is already recorded).</returns>
    private async Task<TranscriptMeta?> ConvertAsync(TranscriptMeta meta, CancellationToken ct)
    {
        if (meta.UploadFileName is null)
        {
            // Converted on an earlier run. A job with neither file can only be uploaded again.
            if (meta.AudioFileName is not null) return meta;
            await FailAsync(meta, FailureKind.Conversion, FailureMessages.For(FailureKind.Conversion), ct);
            return null;
        }

        meta = meta with { Status = JobStatus.Converting, FailureKind = null, ErrorMessage = null };
        await store.SaveMetaAsync(meta, ct);

        var folder = store.FolderOf(meta.Id);
        var uploadPath = Path.Combine(folder, meta.UploadFileName);
        try
        {
            var duration = await audio.ProbeDurationAsync(uploadPath, ct);
            var converted = await audio.ConvertForTranscriptionAsync(uploadPath, folder, ct);
            meta = meta with
            {
                DurationSeconds = Math.Round(duration.TotalSeconds, 3),
                EstimatedCostUsd = Math.Round((decimal)duration.TotalHours * transcriptionOptions.Value.PricePerAudioHourUsd, 4),
                AudioFileName = Path.GetFileName(converted.Path),
                UploadFileName = null,
            };
        }
        catch (AudioProcessingException ex)
        {
            logger.LogWarning(ex, "Could not convert upload for {Id}", meta.Id);
            File.Delete(uploadPath);
            await FailAsync(meta with { UploadFileName = null }, FailureKind.Conversion, FailureMessages.For(FailureKind.Conversion), ct);
            return null;
        }
        // Not in a finally: a shutdown mid-conversion must keep the upload so recovery can convert it again.

        await store.SaveMetaAsync(meta, ct);
        File.Delete(uploadPath);
        return meta;
    }

    private async Task TranscribeAsync(TranscriptMeta meta, CancellationToken ct)
    {
        var audioPath = Path.Combine(store.FolderOf(meta.Id), meta.AudioFileName!);
        var plan = ChunkPlanner.Plan(TimeSpan.FromSeconds(meta.DurationSeconds ?? 0), meta.Settings, transcriptionOptions.Value);

        // Stored parts are only reusable when they were cut the same way and requested with the same settings;
        // otherwise "retry without diarization" would quietly return the old diarized result.
        var signature = $"{plan.Signature}|{Fingerprint(meta.Settings)}";
        if (meta.ChunkPlanSignature != signature)
            store.DeleteRawParts(meta.Id);

        var cached = new Dictionary<int, string>();
        foreach (var chunk in plan.Chunks)
            if (await store.ReadRawPartAsync(meta.Id, chunk.Index, ct) is { } raw)
                cached[chunk.Index] = raw;

        meta = meta with
        {
            Status = JobStatus.Transcribing,
            FailureKind = null,
            ErrorMessage = null,
            ChunkPlanSignature = signature,
            PartsTotal = plan.Chunks.Count,
            PartsDone = cached.Count,
        };
        await store.SaveMetaAsync(meta, ct);

        var parts = new List<PartResult>();
        foreach (var chunk in plan.Chunks)
        {
            var offsetMs = (long)chunk.Start.TotalMilliseconds;
            if (cached.TryGetValue(chunk.Index, out var stored))
            {
                parts.Add(new PartResult(chunk.Index, offsetMs, AzureResponseParser.Parse(stored)));
                continue;
            }

            var (result, rawJson) = plan.Chunks.Count == 1
                ? await client.TranscribeAsync(audioPath, meta.Settings, ct)
                : await TranscribeChunkAsync(audioPath, chunk, meta.Settings, ct);

            await store.SaveRawPartAsync(meta.Id, chunk.Index, rawJson, ct);
            parts.Add(new PartResult(chunk.Index, offsetMs, result));
            meta = meta with { PartsDone = meta.PartsDone + 1 };
            await store.SaveMetaAsync(meta, ct);
        }

        await store.SaveDocumentAsync(meta.Id, TranscriptBuilder.Build(parts, meta.Settings.Diarization), ct);
        await store.SaveMetaAsync(meta with { Status = JobStatus.Ready }, ct);
    }

    private async Task<(AzureTranscribeResult Result, string RawJson)> TranscribeChunkAsync(
        string audioPath, ChunkSpan chunk, TranscriptionSettings settings, CancellationToken ct)
    {
        var partPath = Path.Combine(Path.GetDirectoryName(audioPath)!, $"part-{chunk.Index}{Path.GetExtension(audioPath)}");
        try
        {
            await audio.ExtractSegmentAsync(audioPath, chunk.Start, chunk.Length, partPath, ct);
            return await client.TranscribeAsync(partPath, settings, ct);
        }
        finally
        {
            File.Delete(partPath);
        }
    }

    private static string Fingerprint(TranscriptionSettings s)
    {
        var phrases = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\n', s.Phrases))))[..8];
        return $"d{(s.Diarization ? 1 : 0)}-{s.Style}-{phrases}";
    }

    private async Task<TranscriptMeta> CurrentAsync(Guid id, TranscriptMeta fallback, CancellationToken ct) =>
        await store.GetMetaAsync(id, ct) ?? fallback;

    private async Task<TranscriptMeta> FailAsync(TranscriptMeta meta, FailureKind kind, string message, CancellationToken ct)
    {
        meta = meta with { Status = JobStatus.Failed, FailureKind = kind, ErrorMessage = message };
        await store.SaveMetaAsync(meta, ct);
        return meta;
    }
}

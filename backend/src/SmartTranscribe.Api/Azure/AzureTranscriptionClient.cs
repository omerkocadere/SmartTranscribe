using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.Extensions.Options;
using SmartTranscribe.Api.Options;
using SmartTranscribe.Api.Transcripts;

namespace SmartTranscribe.Api.Azure;

public interface ITranscriptionClient
{
    /// <returns>The parsed result and the raw response body, which callers persist.</returns>
    Task<(AzureTranscribeResult Result, string RawJson)> TranscribeAsync(string audioPath, TranscriptionSettings settings, CancellationToken ct);
}

public sealed class AzureTranscriptionClient(
    HttpClient http,
    IOptions<AzureSpeechOptions> azureOptions,
    IOptions<TranscriptionOptions> transcriptionOptions) : ITranscriptionClient
{
    private const string Path = "speechtotext/transcriptions:transcribe?api-version=2025-10-15";
    private const int MaxRetries = 2;

    public async Task<(AzureTranscribeResult Result, string RawJson)> TranscribeAsync(string audioPath, TranscriptionSettings settings, CancellationToken ct)
    {
        var azure = azureOptions.Value;
        if (!azure.IsConfigured)
            throw new TranscriptionException(FailureKind.NotConfigured, FailureMessages.For(FailureKind.NotConfigured));

        var uri = new Uri(new Uri(azure.Endpoint!.TrimEnd('/') + "/"), Path);
        var definition = TranscriptionDefinition.Build(settings);

        for (var attempt = 0; ; attempt++)
        {
            FailureKind kind;
            string detail;
            try
            {
                using var request = BuildRequest(uri, azure.Key!, audioPath, definition);
                using var response = await http.SendAsync(request, ct);
                var body = await response.Content.ReadAsStringAsync(ct);
                if (response.IsSuccessStatusCode)
                    return (AzureResponseParser.Parse(body), body);

                kind = AzureErrorClassifier.Classify(response.StatusCode, body, settings.Diarization);
                detail = ErrorMessage(body) ?? $"HTTP {(int)response.StatusCode}";
            }
            catch (Exception ex) when (ex is HttpRequestException || (ex is TaskCanceledException && !ct.IsCancellationRequested))
            {
                // Network failures and HttpClient timeouts (not caller cancellation) are worth another attempt.
                kind = FailureKind.Transient;
                detail = ex.Message;
            }

            if (kind != FailureKind.Transient || attempt >= MaxRetries)
                throw new TranscriptionException(kind, FailureMessages.For(kind, detail), detail);

            await Task.Delay(transcriptionOptions.Value.RetryBaseDelay * Math.Pow(4, attempt), ct);
        }
    }

    private static HttpRequestMessage BuildRequest(Uri uri, string key, string audioPath, string definition)
    {
        var audio = new StreamContent(File.OpenRead(audioPath));
        var isMp3 = System.IO.Path.GetExtension(audioPath).Equals(".mp3", StringComparison.OrdinalIgnoreCase);
        audio.Headers.ContentType = new MediaTypeHeaderValue(isMp3 ? "audio/mpeg" : "audio/flac");

        var content = new MultipartFormDataContent
        {
            { audio, "audio", isMp3 ? "audio.mp3" : "audio.flac" },
            { new StringContent(definition), "definition" },
        };
        var request = new HttpRequestMessage(HttpMethod.Post, uri) { Content = content };
        request.Headers.Add("Ocp-Apim-Subscription-Key", key);
        return request;
    }

    private static string? ErrorMessage(string body)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            if (!doc.RootElement.TryGetProperty("error", out var error)) return null;
            if (error.TryGetProperty("innerError", out var inner) && inner.TryGetProperty("message", out var innerMessage))
                return innerMessage.GetString();
            return error.TryGetProperty("message", out var message) ? message.GetString() : null;
        }
        catch (JsonException)
        {
            return string.IsNullOrWhiteSpace(body) ? null : body[..Math.Min(body.Length, 300)];
        }
    }
}

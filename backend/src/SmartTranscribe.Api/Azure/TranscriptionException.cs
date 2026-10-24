using SmartTranscribe.Api.Transcripts;

namespace SmartTranscribe.Api.Azure;

public sealed class TranscriptionException(FailureKind kind, string userMessage, string? detail = null, Exception? inner = null)
    : Exception(detail ?? userMessage, inner)
{
    public FailureKind Kind { get; } = kind;
    public string UserMessage { get; } = userMessage;
}

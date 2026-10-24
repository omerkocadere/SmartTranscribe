namespace SmartTranscribe.Api.Audio;

public sealed class AudioProcessingException(string message, Exception? inner = null) : Exception(message, inner);

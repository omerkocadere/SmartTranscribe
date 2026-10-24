namespace SmartTranscribe.Api.Transcripts;

/// <summary>The Turkish text shown to the user for each failure kind.</summary>
public static class FailureMessages
{
    public static string For(FailureKind kind, string? detail = null) => kind switch
    {
        FailureKind.DiarizationFailed => "Kişi ayrımı bu kayıtta başarısız oldu.",
        FailureKind.Transient => "Azure şu an yanıt vermiyor. Biraz sonra tekrar deneyin.",
        FailureKind.Auth => "Azure anahtarı geçersiz veya bölge yanlış. README'deki kurulum adımlarına bakın.",
        FailureKind.Permanent => $"Azure isteği reddetti: {detail}",
        FailureKind.Conversion => "Ses dosyası okunamadı. Dosya bozuk ya da desteklenmeyen bir formatta olabilir.",
        FailureKind.NotConfigured => "Azure anahtarı ayarlanmamış. README'deki kurulum adımlarına bakın.",
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, null),
    };
}

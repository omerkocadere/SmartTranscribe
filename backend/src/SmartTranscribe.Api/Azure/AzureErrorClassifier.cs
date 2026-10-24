using System.Net;
using SmartTranscribe.Api.Transcripts;

namespace SmartTranscribe.Api.Azure;

public static class AzureErrorClassifier
{
    public static FailureKind Classify(HttpStatusCode status, string body, bool diarizationEnabled)
    {
        var code = (int)status;
        // MAI's diarization path fails on some long recordings with 503 "diarization_unavailable" or a 408 timeout.
        if (status == HttpStatusCode.ServiceUnavailable && body.Contains("diarization", StringComparison.OrdinalIgnoreCase))
            return FailureKind.DiarizationFailed;
        if (status == HttpStatusCode.RequestTimeout)
            return diarizationEnabled ? FailureKind.DiarizationFailed : FailureKind.Transient;
        if (status is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            return FailureKind.Auth;
        if (status == HttpStatusCode.TooManyRequests || code >= 500)
            return FailureKind.Transient;
        return FailureKind.Permanent;
    }
}

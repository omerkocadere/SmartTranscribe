namespace SmartTranscribe.Api.Tests;

public class AzureErrorClassifierTests
{
    [Theory]
    [InlineData(503, "{\"error\":{\"innerError\":{\"code\":\"diarization_unavailable\"}}}", true, FailureKind.DiarizationFailed)]
    [InlineData(408, "", true, FailureKind.DiarizationFailed)]
    [InlineData(408, "", false, FailureKind.Transient)]
    [InlineData(503, "{\"error\":{\"code\":\"ServiceUnavailable\"}}", true, FailureKind.Transient)]
    [InlineData(429, "", true, FailureKind.Transient)]
    [InlineData(500, "", false, FailureKind.Transient)]
    [InlineData(401, "", true, FailureKind.Auth)]
    [InlineData(403, "", false, FailureKind.Auth)]
    [InlineData(400, "{\"error\":{\"code\":\"InvalidArgument\"}}", true, FailureKind.Permanent)]
    public void Classify(int status, string body, bool diar, FailureKind expected)
        => Assert.Equal(expected, AzureErrorClassifier.Classify((HttpStatusCode)status, body, diar));
}

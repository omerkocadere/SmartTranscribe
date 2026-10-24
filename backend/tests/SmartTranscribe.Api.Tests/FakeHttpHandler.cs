namespace SmartTranscribe.Api.Tests;

/// <summary>Replays queued responses and records each request, including multipart parts read at send time.</summary>
public sealed class FakeHttpHandler : HttpMessageHandler
{
    private readonly Queue<(HttpStatusCode Status, string Body)> responses = new();
    public List<HttpRequestMessage> Requests { get; } = [];
    public List<string[]> MultipartPartNames { get; } = [];
    public List<string> Definitions { get; } = [];

    public void Enqueue(HttpStatusCode status, string body) => responses.Enqueue((status, body));

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        Requests.Add(request);
        if (request.Content is MultipartFormDataContent multipart)
        {
            MultipartPartNames.Add(multipart.Select(PartName).ToArray());
            var definition = multipart.FirstOrDefault(p => PartName(p) == "definition");
            if (definition is not null) Definitions.Add(await definition.ReadAsStringAsync(ct));
        }
        var (status, body) = responses.Dequeue();
        return new HttpResponseMessage(status) { Content = new StringContent(body) };
    }

    private static string PartName(HttpContent part) => part.Headers.ContentDisposition!.Name!.Trim('"');
}

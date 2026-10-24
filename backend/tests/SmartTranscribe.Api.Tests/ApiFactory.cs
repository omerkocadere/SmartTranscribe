using System.Net.Http.Headers;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;

namespace SmartTranscribe.Api.Tests;

/// <summary>The real app with the fake Azure client and a throwaway data folder.</summary>
public sealed class ApiFactory : WebApplicationFactory<Program>
{
    public string Root { get; } = Directory.CreateTempSubdirectory("st-api-").FullName;

    public TranscriptStore Store => Services.GetRequiredService<TranscriptStore>();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("Azure:Speech:UseFake", "true");
        builder.UseSetting("Storage:Root", Root);
        builder.UseSetting("Transcription:RetryBaseDelay", "00:00:00");
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing && Directory.Exists(Root)) Directory.Delete(Root, true);
    }

    public static MultipartFormDataContent Multipart(string fileName, byte[] bytes, string? phrases = null, bool diarization = true, string style = "clean")
    {
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("audio/mp4");
        var content = new MultipartFormDataContent
        {
            { file, "file", fileName },
            { new StringContent(diarization ? "true" : "false"), "diarization" },
            { new StringContent(style), "style" },
        };
        if (phrases is not null) content.Add(new StringContent(phrases), "phrases");
        return content;
    }
}

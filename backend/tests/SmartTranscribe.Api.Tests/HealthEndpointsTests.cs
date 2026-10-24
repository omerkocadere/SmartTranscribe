using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace SmartTranscribe.Api.Tests;

public class HealthEndpointsTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task Health_reports_azure_not_configured_without_secrets()
    {
        var client = factory.WithWebHostBuilder(b => b.UseSetting("Azure:Speech:Key", "")).CreateClient();
        var body = await client.GetFromJsonAsync<JsonElement>("/api/health", TestContext.Current.CancellationToken);
        Assert.False(body.GetProperty("azureConfigured").GetBoolean());
        Assert.True(body.GetProperty("ffmpegAvailable").GetBoolean()); // ffmpeg is on PATH on this machine
    }

    [Fact]
    public async Task Health_reports_configured_when_fake_enabled()
    {
        var client = factory.WithWebHostBuilder(b => b.UseSetting("Azure:Speech:UseFake", "true")).CreateClient();
        var body = await client.GetFromJsonAsync<JsonElement>("/api/health", TestContext.Current.CancellationToken);
        Assert.True(body.GetProperty("azureConfigured").GetBoolean());
    }
}

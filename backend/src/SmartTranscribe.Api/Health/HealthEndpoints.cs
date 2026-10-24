using System.Diagnostics;
using Microsoft.Extensions.Options;
using SmartTranscribe.Api.Options;

namespace SmartTranscribe.Api.Health;

public static class HealthEndpoints
{
    private static readonly Lazy<bool> FfmpegAvailable = new(ProbeFfmpeg);

    public static IEndpointRouteBuilder MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/health", (IOptions<AzureSpeechOptions> azure) =>
            Results.Ok(new { azureConfigured = azure.Value.IsConfigured, ffmpegAvailable = FfmpegAvailable.Value }));
        return app;
    }

    private static bool ProbeFfmpeg()
    {
        try
        {
            using var process = Process.Start(new ProcessStartInfo("ffmpeg", "-version")
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true,
            });
            if (process is null) return false;
            if (!process.WaitForExit(5000))
            {
                process.Kill();
                return false;
            }
            return process.ExitCode == 0;
        }
        catch (System.ComponentModel.Win32Exception)
        {
            return false;
        }
    }
}

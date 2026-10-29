using DotNetEnv;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.Options;
using SmartTranscribe.Api;
using SmartTranscribe.Api.Audio;
using SmartTranscribe.Api.Azure;
using SmartTranscribe.Api.Health;
using SmartTranscribe.Api.Jobs;
using SmartTranscribe.Api.Organizer;
using SmartTranscribe.Api.Options;
using SmartTranscribe.Api.Transcripts;

// Load the project's .env (found by walking up from the app's own folder, so the launch folder does not matter).
// NoClobber() keeps real environment variables ahead of .env values.
if (EnvFile.Find(AppContext.BaseDirectory) is { } envFile)
    Env.NoClobber().Load(envFile);

var builder = WebApplication.CreateBuilder(args);

const long maxUploadBytes = 1L << 30;
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = maxUploadBytes);
builder.Services.Configure<FormOptions>(o => o.MultipartBodyLengthLimit = maxUploadBytes);

builder.Services.ConfigureHttpJsonOptions(o => AppJson.Configure(o.SerializerOptions));
builder.Services.Configure<AzureSpeechOptions>(builder.Configuration.GetSection(AzureSpeechOptions.Section));
builder.Services.Configure<TranscriptionOptions>(builder.Configuration.GetSection(TranscriptionOptions.Section));
builder.Services.Configure<StorageOptions>(builder.Configuration.GetSection(StorageOptions.Section));

builder.Services.AddSingleton(sp => new TranscriptStore(
    sp.GetRequiredService<IOptions<StorageOptions>>().Value.ResolveRoot(sp.GetRequiredService<IHostEnvironment>()),
    sp.GetRequiredService<ILogger<TranscriptStore>>()));
builder.Services.AddSingleton(sp => new OrganizerStore(
    sp.GetRequiredService<IOptions<StorageOptions>>().Value.ResolveRoot(sp.GetRequiredService<IHostEnvironment>()),
    sp.GetRequiredService<TranscriptStore>(),
    sp.GetRequiredService<ILogger<OrganizerStore>>()));
builder.Services.AddSingleton<IAudioTools, AudioTools>();
builder.Services.AddHttpClient<AzureTranscriptionClient>((sp, http) =>
    http.Timeout = TimeSpan.FromMinutes(sp.GetRequiredService<IOptions<AzureSpeechOptions>>().Value.TimeoutMinutes));
builder.Services.AddSingleton<FakeTranscriptionClient>();
builder.Services.AddTransient<ITranscriptionClient>(sp =>
    sp.GetRequiredService<IOptions<AzureSpeechOptions>>().Value.UseFake
        ? sp.GetRequiredService<FakeTranscriptionClient>()
        : sp.GetRequiredService<AzureTranscriptionClient>());
builder.Services.AddSingleton<TranscriptionQueue>();
builder.Services.AddScoped<TranscriptionPipeline>();
builder.Services.AddHostedService<TranscriptionWorker>();

var app = builder.Build();

app.MapHealthEndpoints();
app.MapTranscriptEndpoints();
app.MapOrganizerEndpoints();

app.Run();

public partial class Program;

using Microsoft.AspNetCore.Http.Features;
using SmartTranscribe.Api;
using SmartTranscribe.Api.Health;
using SmartTranscribe.Api.Options;

var builder = WebApplication.CreateBuilder(args);

const long maxUploadBytes = 1L << 30;
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = maxUploadBytes);
builder.Services.Configure<FormOptions>(o => o.MultipartBodyLengthLimit = maxUploadBytes);

builder.Services.ConfigureHttpJsonOptions(o => AppJson.Configure(o.SerializerOptions));
builder.Services.Configure<AzureSpeechOptions>(builder.Configuration.GetSection(AzureSpeechOptions.Section));
builder.Services.Configure<TranscriptionOptions>(builder.Configuration.GetSection(TranscriptionOptions.Section));
builder.Services.Configure<StorageOptions>(builder.Configuration.GetSection(StorageOptions.Section));

var app = builder.Build();

app.MapHealthEndpoints();

app.Run();

public partial class Program;

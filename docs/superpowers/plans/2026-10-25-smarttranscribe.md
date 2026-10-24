# SmartTranscribe Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Türkçe ses kayıtlarını (telefon görüşmesi, çok kişili ortam, 2 saate kadar) MAI-Transcribe-2 ile saat damgalı ve konuşmacı ayrımlı Türkçe metne döken, sadece localhost'ta çalışan bir web uygulaması.

**Architecture:** .NET 10 Minimal API backend:
- ffmpeg ile sesi 16 kHz mono FLAC'a çevirir.
- Gerekirse parçalara böler.
- Azure Speech `transcriptions:transcribe` (MAI-Transcribe-2) çağırır.
- Sonucu `data/transcripts/{id}/` altına JSON olarak yazar.
- İşleri tek işçili bir `Channel` kuyruğunda sırayla yürütür.

Angular 22 + PrimeNG 22 frontend:
- Dosyayı yükler, durumu 2 saniyede bir sorgular.
- Dökümü ses oynatıcıyla senkron gösterir.
- Düzenlemeleri otomatik kaydeder.

**Tech Stack:**
- Backend: .NET 10, ASP.NET Core Minimal API, xUnit v3, `Microsoft.AspNetCore.Mvc.Testing`, `DocumentFormat.OpenXml`, ffmpeg/ffprobe 9 (PATH).
- Frontend: Angular 22, PrimeNG 22, `@primeuix/themes` 3, Tailwind CSS 4 + `tailwindcss-primeui`, Vitest.

**Spec:** `docs/superpowers/specs/2026-10-25-smarttranscribe-design.md`

## Global Constraints

- Hedef framework `net10.0`; Angular `^22`, PrimeNG `^22`, `@primeuix/themes` `^3`, Tailwind `^4`, TypeScript `~6.0`. Sürümler `C:\Users\zorka\Desktop\Store\Codes\Noktacode\KuyumSmart\KuyumSmart-Saas\src\angular\package.json` ile hizalı.
- Azure çağrısı: `POST {Endpoint}/speechtotext/transcriptions:transcribe?api-version=2025-10-15`, `multipart/form-data` (`audio`, `definition`), başlık `Ocp-Apim-Subscription-Key`. `locales` her zaman `["tr"]`, model `"MAI-Transcribe-2"`, `timestamps: "segment"`.
- Azure tek istek sınırı: < 2 saat ve < 250 MB. Tek parça sınırı 119 dakika; bölünürse parça < 115 dakika. FLAC 240 MB'ı aşarsa MP3 96 kbps 16 kHz mono.
- Fiyat: `Transcription:PricePerAudioHourUsd = 0.10` (appsettings), maliyet = süre(saat) × fiyat.
- Bölge varsayılanı README'de `northeurope`.
- Gizli bilgiler: Azure anahtarı/endpoint sadece `dotnet user-secrets` (`Azure:Speech:Key`, `Azure:Speech:Endpoint`). PrimeNG anahtarı sadece `frontend/src/environments/license.local.ts` (gitignore). Ses dosyaları, `data/` ve bu iki dosya asla commit'lenmez.
- Portlar: backend `http://localhost:5080`, frontend `http://localhost:4310`, `/api` proxy'si backend'e.
- Saat damgası formatı her yerde `hh:mm:ss` (saat dahil, ör. `00:03:12`). SRT'de `hh:mm:ss,mmm`.
- JSON: camelCase, enum'lar string (`JsonStringEnumConverter` camelCase).
- Arayüz metinleri Türkçe ve aşağıdaki sabitlerle birebir:
  - Durumlar: `Kuyrukta`, `Dönüştürülüyor`, `Yazıya dökülüyor`, `Hazır`, `Başarısız`.
  - Varsayılan konuşmacı adı: `Konuşmacı {n}`; çok parçalı: `P{p}-Konuşmacı {n}`.
  - Tek konuşmacı uyarısı: `Kayıtta tek konuşmacı bulundu; birden fazla kişi konuştuysa kişi ayrımı başarısız olmuş olabilir.`
  - Bölme uyarısı: `Kayıt {n} parçaya bölündü; parçalar arasında konuşmacı numaraları eşleşmeyebilir.`
  - Konuşma yok: `Kayıtta konuşma bulunamadı.`
  - Butonlar: `30 dakikalık parçalarla tekrar dene`, `Kişi ayrımı olmadan tekrar dene`, `Tekrar dene`.
  - Hata mesajları (`FailureKind` → mesaj):
    - DiarizationFailed: `Kişi ayrımı bu kayıtta başarısız oldu.`
    - Transient: `Azure şu an yanıt vermiyor. Biraz sonra tekrar deneyin.`
    - Auth: `Azure anahtarı geçersiz veya bölge yanlış. README'deki kurulum adımlarına bakın.`
    - Permanent: `Azure isteği reddetti: {detay}`
    - Conversion: `Ses dosyası okunamadı. Dosya bozuk ya da desteklenmeyen bir formatta olabilir.`
    - NotConfigured: `Azure anahtarı ayarlanmamış. README'deki kurulum adımlarına bakın.`
- Sadece koyu tema: `<html class="dark">` sabit, `darkModeSelector: '.dark'`, tema değiştirici yok.
- Kod kimlikleri İngilizce; yorumlar az ve İngilizce.

## Review Focus

1. **Ses olmayan veya bozuk dosya** (ör. `.m4a` uzantılı PDF). ffprobe başarısız olur → iş `Failed`, `FailureKind.Conversion`, Türkçe mesaj; yüklenen geçici dosya silinir. Test: Task 2 `ProbeDuration_throws_AudioProcessingException_for_non_audio` ve Task 7 `Corrupt_upload_fails_with_conversion_kind_and_removes_upload`.
2. **Sessiz veya çok kısa kayıt** (Azure 0 phrase döndürür). İş `Ready`, boş blok listesi, `noSpeech` uyarısı. Arayüz boş durum gösterir, çökmez. Test: Task 5 `Zero_phrases_yields_empty_blocks_and_noSpeech_warning`.
3. **Boşluk ve Türkçe karakterli dosya adları** (`Eli 3.m4a`, `Ünal Bey görüşme.m4a`). ffmpeg argümanları bozulmaz, indirme adı doğru gelir (RFC 5987 `filename*`). Test: Task 2 `Convert_handles_path_with_spaces_and_turkish_chars`, Task 9 `Export_sets_utf8_filename`.
4. **İşlem sürerken uygulamanın kapanması.** Açılışta `Queued/Converting/Transcribing` işler kuyruğa geri alınır. Diskteki `azure-raw-p{n}.json` parçaları tekrar gönderilmez (çift ücret yok). Test: Task 7 `Recovery_requeues_unfinished_jobs` ve `Resume_skips_parts_already_on_disk`.
5. **Tekrar deneme sürerken otomatik kayıt.** Döküm `Ready` değilken gelen `PUT /document` 409 döner ve frontend bunu sessizce yutmaz. Ayrıca `Ready` bir dökümü tekrar denemek kullanıcı düzenlemelerini siler; frontend önce onay ister. Test: Task 8 `Update_document_returns_409_when_not_ready`.

---

## Dosya Yapısı

```
backend/
  SmartTranscribe.slnx
  src/SmartTranscribe.Api/
    Program.cs                      # DI, JSON, limits, endpoint mapping, `public partial class Program`
    appsettings.json
    Properties/launchSettings.json  # http://localhost:5080
    Options/AzureSpeechOptions.cs   # Endpoint, Key, TimeoutMinutes, UseFake
    Options/TranscriptionOptions.cs # PricePerAudioHourUsd, DiarizationChunkMinutes, RetryBaseDelay
    Options/StorageOptions.cs       # Root
    Health/HealthEndpoints.cs
    Audio/AudioTools.cs             # IAudioTools + ffmpeg/ffprobe impl
    Audio/AudioProcessingException.cs
    Audio/ChunkPlanner.cs           # pure planning of parts
    Azure/AzureModels.cs            # AzureTranscribeResult, AzurePhrase
    Azure/TranscriptionDefinition.cs# definition JSON builder
    Azure/AzureErrorClassifier.cs
    Azure/TranscriptionException.cs # carries FailureKind
    Azure/AzureTranscriptionClient.cs
    Azure/FakeTranscriptionClient.cs
    Transcripts/TranscriptModels.cs # enums + records
    Transcripts/TranscriptBuilder.cs
    Transcripts/TranscriptStore.cs
    Transcripts/TranscriptEndpoints.cs
    Jobs/TranscriptionQueue.cs
    Jobs/TranscriptionPipeline.cs
    Jobs/TranscriptionWorker.cs     # BackgroundService + startup recovery
    Export/TimeFormat.cs
    Export/TranscriptExporters.cs   # TXT, SRT, DOCX
  tests/SmartTranscribe.Api.Tests/
    (one test file per production unit, same names + "Tests")
    TestAudio.cs                    # generates sine/silence fixtures with ffmpeg
frontend/                           # ng new output
  proxy.conf.json
  src/environments/license.local.example.ts (commit) / license.local.ts (gitignore)
  src/app/
    app.config.ts  app.routes.ts  app.ts
    core/theme/smart-preset.ts
    core/api/models.ts  core/api/transcripts-api.ts
    core/format/time.ts
    features/home/home.page.ts  upload-panel.ts  history-list.ts
    features/transcript/transcript.page.ts  transcript-state.ts  audio-bar.ts
    features/transcript/block-item.ts  speaker-panel.ts  status-panel.ts  speaker-colors.ts
start.ps1
README.md
```

---

### Task 1: Backend iskeleti, ayarlar ve sağlık uç noktası

**Files:**
- Create: `backend/SmartTranscribe.slnx`, `backend/src/SmartTranscribe.Api/*` (Program.cs, appsettings.json, launchSettings.json, Options/*.cs, Health/HealthEndpoints.cs)
- Create: `backend/tests/SmartTranscribe.Api.Tests/SmartTranscribe.Api.Tests.csproj`, `HealthEndpointsTests.cs`
- Modify: `.gitignore` (ekle: `frontend/src/environments/license.local.ts`, `TestResults/`)

**Interfaces:**
- Produces:
  - `AzureSpeechOptions { string? Endpoint; string? Key; int TimeoutMinutes = 30; bool UseFake; bool IsConfigured => UseFake || (!string.IsNullOrWhiteSpace(Endpoint) && !string.IsNullOrWhiteSpace(Key)); }` (section `Azure:Speech`).
  - `TranscriptionOptions { decimal PricePerAudioHourUsd = 0.10m; int? DiarizationChunkMinutes; TimeSpan RetryBaseDelay = TimeSpan.FromSeconds(2); }` (section `Transcription`).
  - `StorageOptions { string Root = "../../../data"; }` (section `Storage`). Root, `ContentRootPath`'e göre çözülür; `StorageOptions.ResolveRoot(IHostEnvironment) : string`.
  - `GET /api/health` → `{ azureConfigured: bool, ffmpegAvailable: bool }`.
  - `public partial class Program` (WebApplicationFactory için).
  - JSON ayarları: camelCase + `JsonStringEnumConverter(JsonNamingPolicy.CamelCase)`.

- [ ] **Step 1: Projeleri oluştur**

  Komutlar: `dotnet new web -n SmartTranscribe.Api -o backend/src/SmartTranscribe.Api -f net10.0`, `dotnet new xunit3 -n SmartTranscribe.Api.Tests -o backend/tests/SmartTranscribe.Api.Tests`. Şablon yoksa `xunit` + `xunit.v3` paketi kullan. Sonra `dotnet new sln --format slnx` ve iki projeyi ekle. Test projesine `Microsoft.AspNetCore.Mvc.Testing` ve proje referansı ekle. `dotnet user-secrets init --project backend/src/SmartTranscribe.Api`. `launchSettings.json`'da tek profil: `http://localhost:5080`, `ASPNETCORE_ENVIRONMENT=Development`.

- [ ] **Step 2: Failing test yaz**

```csharp
public class HealthEndpointsTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task Health_reports_azure_not_configured_without_secrets()
    {
        var client = factory.WithWebHostBuilder(b => b.UseSetting("Azure:Speech:Key", "")).CreateClient();
        var body = await client.GetFromJsonAsync<JsonElement>("/api/health");
        Assert.False(body.GetProperty("azureConfigured").GetBoolean());
        Assert.True(body.GetProperty("ffmpegAvailable").GetBoolean()); // ffmpeg is on PATH on this machine
    }

    [Fact]
    public async Task Health_reports_configured_when_fake_enabled()
    {
        var client = factory.WithWebHostBuilder(b => b.UseSetting("Azure:Speech:UseFake", "true")).CreateClient();
        var body = await client.GetFromJsonAsync<JsonElement>("/api/health");
        Assert.True(body.GetProperty("azureConfigured").GetBoolean());
    }
}
```

- [ ] **Step 3: Testi çalıştır, başarısız olduğunu gör**

  Run: `dotnet test backend/SmartTranscribe.slnx`. Expected: FAIL (404 / Program erişilemez).

- [ ] **Step 4: Program.cs, Options ve HealthEndpoints'i yaz**

  `ffmpegAvailable`: `ffmpeg -version` süreci 5 sn içinde exit code 0 dönerse true; sonuç ilk çağrıda hesaplanıp önbelleğe alınır. Kestrel `MaxRequestBodySize` ve `FormOptions.MultipartBodyLengthLimit` = 1 GB (`1L << 30`) burada ayarlanır.

- [ ] **Step 5: Testleri çalıştır, geçtiğini gör**

  Run: `dotnet test backend/SmartTranscribe.slnx`. Expected: PASS (2).

- [ ] **Step 6: Commit**

  `git add backend .gitignore && git commit -m "feat(backend): scaffold API with options and health endpoint"`

---

### Task 2: Ses araçları ve parça planlayıcı

**Files:**
- Create: `backend/src/SmartTranscribe.Api/Audio/AudioTools.cs`, `AudioProcessingException.cs`, `ChunkPlanner.cs`
- Test: `backend/tests/SmartTranscribe.Api.Tests/AudioToolsTests.cs`, `ChunkPlannerTests.cs`, `TestAudio.cs`

**Interfaces:**
- Consumes: `TranscriptionOptions` (Task 1), `TranscriptionSettings` tanımı aşağıda (Task 5'teki model dosyasına bu task'ta konur: `Transcripts/TranscriptModels.cs`).
- Produces:
  - `enum TranscribeStyle { Clean, Verbatim }`
  - `record TranscriptionSettings(bool Diarization, TranscribeStyle Style, IReadOnlyList<string> Phrases, int? ChunkMinutes)`
  - `interface IAudioTools`:
    - `Task<TimeSpan> ProbeDurationAsync(string path, CancellationToken ct)`
    - `Task<ConvertedAudio> ConvertForTranscriptionAsync(string inputPath, string outputDirectory, CancellationToken ct)`
    - `Task ExtractSegmentAsync(string sourcePath, TimeSpan start, TimeSpan length, string outputPath, CancellationToken ct)`
  - `record ConvertedAudio(string Path, string Format /* "flac" | "mp3" */, long SizeBytes)`; dosya adı `audio.flac` veya `audio.mp3`.
  - `class AudioProcessingException(string message, Exception? inner = null) : Exception`
  - `static class ChunkPlanner { static ChunkPlan Plan(TimeSpan duration, TranscriptionSettings settings, TranscriptionOptions options); }`
  - `record ChunkPlan(IReadOnlyList<ChunkSpan> Chunks, string Signature)`, `record ChunkSpan(int Index /* 1-based */, TimeSpan Start, TimeSpan Length)`
  - `const long FlacSizeLimitBytes = 240L * 1024 * 1024` (AudioTools içinde, test için `internal` override edilebilir ctor parametresi).

Planlama kuralları:
1. `chunkMinutes = settings.ChunkMinutes ?? (settings.Diarization && options.DiarizationChunkMinutes is int m && duration >= TimeSpan.FromMinutes(m) ? m : null)`.
2. `chunkMinutes` varsa sabit uzunluklu parçalar (son parça kısa); imza `fixed{m}`.
3. Yoksa `duration > 119 dk` ise `n = ceil(duration / 115 dk)` eşit parça; imza `eq{n}`.
4. Yoksa tek parça; imza `single`.

- [ ] **Step 1: ChunkPlanner için failing testler**

```csharp
static TranscriptionSettings S(bool diar = true, int? chunk = null) => new(diar, TranscribeStyle.Clean, [], chunk);
static TranscriptionOptions O(int? diarChunk = null) => new() { DiarizationChunkMinutes = diarChunk };

[Fact] public void Short_recording_is_single_part()
{ var p = ChunkPlanner.Plan(TimeSpan.FromMinutes(5.5), S(), O()); Assert.Single(p.Chunks); Assert.Equal("single", p.Signature); }

[Fact] public void Exactly_119_minutes_is_single_part()
{ Assert.Single(ChunkPlanner.Plan(TimeSpan.FromMinutes(119), S(), O()).Chunks); }

[Fact] public void Just_over_119_minutes_splits_into_two_equal_parts()
{
    var d = TimeSpan.FromMinutes(119) + TimeSpan.FromSeconds(1);
    var p = ChunkPlanner.Plan(d, S(), O());
    Assert.Equal(2, p.Chunks.Count); Assert.Equal("eq2", p.Signature);
    Assert.Equal(d, p.Chunks[0].Length + p.Chunks[1].Length);
    Assert.Equal(p.Chunks[0].Length, p.Chunks[1].Start);
}

[Fact] public void Four_hours_splits_into_three_parts_under_115_minutes()
{
    var p = ChunkPlanner.Plan(TimeSpan.FromMinutes(240), S(), O());
    Assert.Equal(3, p.Chunks.Count); Assert.All(p.Chunks, c => Assert.True(c.Length < TimeSpan.FromMinutes(115)));
}

[Fact] public void Chunked_retry_uses_fixed_30_minute_parts()
{
    var p = ChunkPlanner.Plan(TimeSpan.FromMinutes(65), S(chunk: 30), O());
    Assert.Equal([30d, 30d, 5d], p.Chunks.Select(c => c.Length.TotalMinutes));
    Assert.Equal("fixed30", p.Signature);
}

[Fact] public void Diarization_chunk_setting_applies_only_at_or_above_threshold()
{
    Assert.Single(ChunkPlanner.Plan(TimeSpan.FromMinutes(25), S(), O(30)).Chunks);
    Assert.Equal(2, ChunkPlanner.Plan(TimeSpan.FromMinutes(31), S(), O(30)).Chunks.Count);
}

[Fact] public void Diarization_chunk_setting_is_ignored_without_diarization()
{ Assert.Single(ChunkPlanner.Plan(TimeSpan.FromMinutes(90), S(diar: false), O(30)).Chunks); }
```

- [ ] **Step 2: Çalıştır, FAIL gör.** Run: `dotnet test backend/SmartTranscribe.slnx --filter ChunkPlannerTests`

- [ ] **Step 3: `TranscriptModels.cs` içine `TranscribeStyle` + `TranscriptionSettings`, ve `ChunkPlanner.Plan` yaz. Testleri geçir.**

- [ ] **Step 4: AudioTools için failing testler**

  `TestAudio.CreateSineAsync(string dir, string fileName, TimeSpan duration, string codecArgs = "-c:a aac")` ffmpeg `-f lavfi -i sine=frequency=440:duration=N` ile fixture üretir. Her test kendi `Directory.CreateTempSubdirectory()` klasörünü kullanır ve sonunda siler.

```csharp
[Fact] public async Task ProbeDuration_returns_length_of_m4a()
{ var f = await TestAudio.CreateSineAsync(dir, "a.m4a", TimeSpan.FromSeconds(3));
  var d = await tools.ProbeDurationAsync(f, ct); Assert.InRange(d.TotalSeconds, 2.9, 3.2); }

[Fact] public async Task ProbeDuration_throws_AudioProcessingException_for_non_audio()
{ var f = Path.Combine(dir, "fake.m4a"); await File.WriteAllTextAsync(f, "%PDF-1.7 not audio");
  await Assert.ThrowsAsync<AudioProcessingException>(() => tools.ProbeDurationAsync(f, ct)); }

[Fact] public async Task Convert_produces_16khz_mono_flac()
{ var f = await TestAudio.CreateSineAsync(dir, "a.m4a", TimeSpan.FromSeconds(3));
  var c = await tools.ConvertForTranscriptionAsync(f, dir, ct);
  Assert.Equal("flac", c.Format); Assert.Equal(Path.Combine(dir, "audio.flac"), c.Path);
  var (rate, channels) = await TestAudio.ProbeStreamAsync(c.Path); Assert.Equal(16000, rate); Assert.Equal(1, channels); }

[Fact] public async Task Convert_falls_back_to_mp3_when_flac_exceeds_limit()
{ var tools = new AudioTools(flacSizeLimitBytes: 1); // force fallback
  var f = await TestAudio.CreateSineAsync(dir, "a.m4a", TimeSpan.FromSeconds(3));
  var c = await tools.ConvertForTranscriptionAsync(f, dir, ct);
  Assert.Equal("mp3", c.Format); Assert.False(File.Exists(Path.Combine(dir, "audio.flac"))); }

[Fact] public async Task Convert_handles_path_with_spaces_and_turkish_chars()
{ var sub = Directory.CreateDirectory(Path.Combine(dir, "Ünal Bey görüşme")).FullName;
  var f = await TestAudio.CreateSineAsync(sub, "Eli 3 şçğ.m4a", TimeSpan.FromSeconds(2));
  var c = await tools.ConvertForTranscriptionAsync(f, sub, ct); Assert.True(File.Exists(c.Path)); }

[Fact] public async Task ExtractSegment_cuts_requested_window()
{ var f = await TestAudio.CreateSineAsync(dir, "a.m4a", TimeSpan.FromSeconds(10));
  var c = await tools.ConvertForTranscriptionAsync(f, dir, ct); var part = Path.Combine(dir, "part.flac");
  await tools.ExtractSegmentAsync(c.Path, TimeSpan.FromSeconds(4), TimeSpan.FromSeconds(3), part, ct);
  Assert.InRange((await tools.ProbeDurationAsync(part, ct)).TotalSeconds, 2.8, 3.2); }
```

- [ ] **Step 5: Çalıştır, FAIL gör.**

- [ ] **Step 6: `AudioTools : IAudioTools` yaz**

  `Process` + `ArgumentList` kullan (string birleştirme yok; boşluk ve Türkçe karakter güvenliği için).
  - ffprobe: `-v error -show_entries format=duration -of default=nw=1:nk=1`, invariant culture ile parse.
  - FLAC: `-ac 1 -ar 16000 -c:a flac -compression_level 8`.
  - MP3: `-ac 1 -ar 16000 -c:a libmp3lame -b:a 96k`.
  - Segment: `-ss {start} -t {length} -i src -c copy`.
  - Sıfır olmayan exit code → stderr'in son 500 karakteriyle `AudioProcessingException`.

- [ ] **Step 7: Tüm testler PASS.** Run: `dotnet test backend/SmartTranscribe.slnx`

- [ ] **Step 8: Commit** `feat(backend): add ffmpeg audio tools and chunk planner`

---

### Task 3: Azure istemcisi (definition, cevap ayrıştırma, hata sınıflama, tekrar) ve sahte istemci

**Files:**
- Create: `backend/src/SmartTranscribe.Api/Azure/*.cs` (AzureModels, TranscriptionDefinition, AzureErrorClassifier, TranscriptionException, AzureTranscriptionClient, FakeTranscriptionClient)
- Modify: `Program.cs` (DI: `UseFake` ise `FakeTranscriptionClient`, değilse typed `HttpClient` ile `AzureTranscriptionClient`, timeout `TimeoutMinutes`)
- Test: `TranscriptionDefinitionTests.cs`, `AzureErrorClassifierTests.cs`, `AzureTranscriptionClientTests.cs`

**Interfaces:**
- Consumes: `TranscriptionSettings`, `TranscribeStyle` (Task 2), `AzureSpeechOptions`, `TranscriptionOptions` (Task 1)
- Produces:
  - `enum FailureKind { DiarizationFailed, Transient, Auth, Permanent, Conversion, NotConfigured }` (TranscriptModels.cs)
  - `record AzureTranscribeResult(long DurationMilliseconds, IReadOnlyList<AzurePhrase> Phrases)`
  - `record AzurePhrase(long OffsetMilliseconds, long DurationMilliseconds, string Text, int? Speaker, double? Confidence)`
  - `static class TranscriptionDefinition { static string Build(TranscriptionSettings s); }`
  - `static class AzureErrorClassifier { static FailureKind Classify(HttpStatusCode status, string body, bool diarizationEnabled); }`
  - `class TranscriptionException(FailureKind kind, string userMessage, string? detail = null) : Exception { FailureKind Kind; string UserMessage; }`
  - `interface ITranscriptionClient { Task<(AzureTranscribeResult Result, string RawJson)> TranscribeAsync(string audioPath, TranscriptionSettings settings, CancellationToken ct); }`
  - `static class FailureMessages { static string For(FailureKind kind, string? detail = null); }`: Global Constraints'teki Türkçe metinler.

Sınıflama kuralları:
- 503 ve gövdede (büyük/küçük harf duyarsız) `diarization` geçiyor → DiarizationFailed.
- 408 ve kişi ayrımı açık → DiarizationFailed.
- 401/403 → Auth.
- 408 (kişi ayrımı kapalı), 429, diğer 5xx → Transient.
- Kalan 4xx → Permanent.

Tekrar: sadece Transient için en fazla 2 tekrar, bekleme `RetryBaseDelay × 4^deneme` (2 sn, 8 sn). Diğer sınıflar hemen `TranscriptionException` fırlatır. Ağ hataları (`HttpRequestException`, timeout'tan gelen `TaskCanceledException`, kullanıcı iptali değilse) Transient sayılır.

- [ ] **Step 1: Failing testler**

```csharp
[Fact] public void Definition_matches_spec_with_diarization_and_phrases()
{
    var json = JsonNode.Parse(TranscriptionDefinition.Build(new(true, TranscribeStyle.Clean, ["Ünal Bey", "KuyumSmart"], null)))!;
    Assert.Equal("tr", json["locales"]![0]!.GetValue<string>());
    Assert.True(json["diarization"]!["enabled"]!.GetValue<bool>());
    Assert.True(json["enhancedMode"]!["enabled"]!.GetValue<bool>());
    Assert.Equal("MAI-Transcribe-2", json["enhancedMode"]!["model"]!.GetValue<string>());
    Assert.Equal("segment", json["enhancedMode"]!["modelOptions"]!["timestamps"]!.GetValue<string>());
    Assert.Equal("clean", json["enhancedMode"]!["modelOptions"]!["transcribeStyle"]!.GetValue<string>());
    Assert.Equal(["Ünal Bey", "KuyumSmart"], json["phraseList"]!["phrases"]!.AsArray().Select(n => n!.GetValue<string>()));
}

[Fact] public void Definition_omits_diarization_and_phraseList_when_off_or_empty()
{
    var json = JsonNode.Parse(TranscriptionDefinition.Build(new(false, TranscribeStyle.Verbatim, [], null)))!.AsObject();
    Assert.False(json.ContainsKey("diarization")); Assert.False(json.ContainsKey("phraseList"));
    Assert.Equal("verbatim", json["enhancedMode"]!["modelOptions"]!["transcribeStyle"]!.GetValue<string>());
}

[Theory]
[InlineData(503, "{\"error\":{\"innerError\":{\"code\":\"diarization_unavailable\"}}}", true, FailureKind.DiarizationFailed)]
[InlineData(408, "", true, FailureKind.DiarizationFailed)]
[InlineData(408, "", false, FailureKind.Transient)]
[InlineData(503, "{\"error\":{\"code\":\"ServiceUnavailable\"}}", true, FailureKind.Transient)]
[InlineData(429, "", true, FailureKind.Transient)]
[InlineData(401, "", true, FailureKind.Auth)]
[InlineData(403, "", false, FailureKind.Auth)]
[InlineData(400, "{\"error\":{\"code\":\"InvalidArgument\"}}", true, FailureKind.Permanent)]
public void Classify(int status, string body, bool diar, FailureKind expected)
    => Assert.Equal(expected, AzureErrorClassifier.Classify((HttpStatusCode)status, body, diar));
```

`AzureTranscriptionClientTests`: sahte `HttpMessageHandler`, sıralı cevaplar döner ve gelen istekleri kaydeder; `RetryBaseDelay = TimeSpan.Zero`.

```csharp
[Fact] public async Task Sends_multipart_with_key_header_and_parses_phrases()
{
    handler.Enqueue(HttpStatusCode.OK, """{"durationMilliseconds":4000,"phrases":[{"offsetMilliseconds":40,"durationMilliseconds":900,"text":"Merhaba.","speaker":1,"confidence":0.9}]}""");
    var (result, raw) = await client.TranscribeAsync(audioPath, settings, ct);
    var req = handler.Requests.Single();
    Assert.Equal("/speechtotext/transcriptions:transcribe", req.RequestUri!.AbsolutePath);
    Assert.Equal("api-version=2025-10-15", req.RequestUri.Query.TrimStart('?'));
    Assert.Equal("test-key", req.Headers.GetValues("Ocp-Apim-Subscription-Key").Single());
    Assert.Equal(["audio", "definition"], handler.MultipartPartNames[0]);
    Assert.Equal(new AzurePhrase(40, 900, "Merhaba.", 1, 0.9), result.Phrases.Single());
    Assert.Contains("\"Merhaba.\"", raw);
}

[Fact] public async Task Retries_transient_twice_then_throws_transient()
{ handler.Enqueue(HttpStatusCode.TooManyRequests, ""); handler.Enqueue(HttpStatusCode.BadGateway, ""); handler.Enqueue(HttpStatusCode.ServiceUnavailable, "{}");
  var ex = await Assert.ThrowsAsync<TranscriptionException>(() => client.TranscribeAsync(audioPath, settings, ct));
  Assert.Equal(FailureKind.Transient, ex.Kind); Assert.Equal(3, handler.Requests.Count); }

[Fact] public async Task Transient_then_success_returns_result()
{ handler.Enqueue(HttpStatusCode.TooManyRequests, ""); handler.Enqueue(HttpStatusCode.OK, """{"durationMilliseconds":1,"phrases":[]}""");
  var (r, _) = await client.TranscribeAsync(audioPath, settings, ct); Assert.Empty(r.Phrases); }

[Fact] public async Task Diarization_failure_is_not_retried()
{ handler.Enqueue(HttpStatusCode.ServiceUnavailable, """{"error":{"code":"diarization_unavailable"}}""");
  var ex = await Assert.ThrowsAsync<TranscriptionException>(() => client.TranscribeAsync(audioPath, settings, ct));
  Assert.Equal(FailureKind.DiarizationFailed, ex.Kind); Assert.Single(handler.Requests);
  Assert.Equal("Kişi ayrımı bu kayıtta başarısız oldu.", ex.UserMessage); }
```

- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: Kodu yaz.** Gönderilen `audio` part'ının `Content-Type`'ı uzantıya göre `audio/flac` veya `audio/mpeg`, dosya adı `audio.flac`/`audio.mp3`. Dosya `FileStream` ile akıtılır (belleğe okunmaz). Cevap `JsonSerializerDefaults.Web` ile ayrıştırılır; bilinmeyen alanlar yok sayılır.
- [ ] **Step 4: `FakeTranscriptionClient` yaz.** 1.5 sn bekler, sonra 2 konuşmacılı 6 Türkçe phrase döner (ör. `"Merhaba, Ünal Bey ben Eli."` / `"Merhaba Eli, buyurun."`). Phrase'ler 3 sn aralıklarla dizilir, `RawJson` bunların serileştirilmiş hali. Sadece `Azure:Speech:UseFake=true` iken kayıtlı. Frontend geliştirme ve uçtan uca kontrol için.
- [ ] **Step 5: PASS.** Run: `dotnet test backend/SmartTranscribe.slnx`
- [ ] **Step 6: Commit** `feat(backend): add Azure MAI-Transcribe client with error classification and retries`

---

### Task 4: Canlı doğrulama (kullanıcının Azure anahtarıyla) — CHECKPOINT

Spec bölüm 5.5'teki "ilk adım" testi. Kullanıcı Azure kaynağını kurmadan bu task tamamlanamaz. O durumda task'ı **blocked** olarak işaretle, Task 5'e devam et ve Task 14'ten önce buraya dön.

**Files:**
- Create: `backend/tests/SmartTranscribe.Api.Tests/LiveAzureTests.cs`
- Create: `README.md` (sadece "Azure kurulumu" bölümü; Task 14 tamamlar)

**Interfaces:**
- Consumes: `AudioTools` (Task 2), `AzureTranscriptionClient` (Task 3)

- [ ] **Step 1: README'ye Azure kurulum adımlarını yaz (Türkçe)**
  1. azure.microsoft.com'dan ücretsiz hesap.
  2. Portalda "Foundry / AI Services" ya da "Speech" kaynağı oluştur: bölge **North Europe**, fiyat katmanı **S0**.
  3. Kaynak → Keys and Endpoint.
  4. Komutlar:
     - `dotnet user-secrets set "Azure:Speech:Key" "<KEY>" --project backend/src/SmartTranscribe.Api`
     - `dotnet user-secrets set "Azure:Speech:Endpoint" "https://<ad>.cognitiveservices.azure.com" --project backend/src/SmartTranscribe.Api`

- [ ] **Step 2: Canlı testi yaz**

  Test projesi API'nin `UserSecretsId`'sini kullanır (`AddUserSecrets(typeof(Program).Assembly)`). Ses yolu `SMARTTRANSCRIBE_LIVE_AUDIO` ortam değişkeninden okunur. Anahtar ya da değişken yoksa `Assert.Skip("...")`. Test şunları yapar:
  - Sesi geçici klasöre dönüştürür, `Diarization=true, Clean, phrases=[]` ile gönderir.
  - Ham JSON'u `%TEMP%\smarttranscribe-live-{timestamp}.json`'a yazar (repoya değil).
  - Assert: `Phrases.Count > 0`, en az bir phrase'de `Speaker != null`.
  - `ITestOutputHelper`'a şunları yazar: süre, phrase sayısı, farklı konuşmacı sayısı, ilk 10 satır `[hh:mm:ss] S{n}: text`.

- [ ] **Step 3: Kullanıcıdan anahtarı girmesini iste ve çalıştır**

  Run: `$env:SMARTTRANSCRIBE_LIVE_AUDIO="C:\Users\zorka\Desktop\Unal Bey\Eli 3.m4a"; dotnet test backend/SmartTranscribe.slnx --filter LiveAzureTests --logger "console;verbosity=detailed"`

  Expected: PASS. Çıktıda Türkçe metin ve ≥ 2 konuşmacı. Çıktıyı kullanıcıya göster, Türkçe kalitesini birlikte değerlendirin.

- [ ] **Step 4: Ham JSON'dan öğrenilenleri işle**
  - `speaker` 0'dan mı 1'den mi başlıyor? Task 5 her iki durumu da ilk görünme sırasına göre eşlediği için kod değişmez; bulguyu task notuna yaz.
  - `phrases` dışında beklenmedik bir yapı varsa (ör. konuşmacının sadece `words` içinde gelmesi) Task 3'ün ayrıştırmasını düzelt ve testine ekle.

- [ ] **Step 5: Kullanıcıda 30 dakikadan uzun bir kayıt varsa aynı testi onunla da çalıştır**

  Kişi ayrımı tutarlı şekilde başarısız olursa `appsettings.json`'da `"Transcription": { "DiarizationChunkMinutes": 30 }` yap ve kullanıcıya bildir.

- [ ] **Step 6: Commit** `test(backend): add opt-in live Azure verification` (+ README)

---

### Task 5: Döküm modeli ve TranscriptBuilder

**Files:**
- Modify: `backend/src/SmartTranscribe.Api/Transcripts/TranscriptModels.cs`
- Create: `backend/src/SmartTranscribe.Api/Transcripts/TranscriptBuilder.cs`
- Test: `TranscriptBuilderTests.cs`

**Interfaces:**
- Consumes: `AzureTranscribeResult`, `AzurePhrase` (Task 3)
- Produces (TranscriptModels.cs):
  - `enum JobStatus { Queued, Converting, Transcribing, Ready, Failed }`
  - `enum RetryMode { Same, Chunked, NoDiarization }`
  - `record TranscriptBlock(string Id, long StartMs, long EndMs, string SpeakerKey, string Text)`
  - `record TranscriptWarning(string Code /* "singleSpeaker" | "splitIntoParts" | "noSpeech" */, string Message)`
  - `record TranscriptDocument(IReadOnlyList<TranscriptBlock> Blocks, IReadOnlyDictionary<string, string> Speakers, IReadOnlyList<TranscriptWarning> Warnings)`
  - `record PartResult(int PartIndex /* 1-based */, long OffsetMs, AzureTranscribeResult Result)`
  - `static class TranscriptBuilder { static TranscriptDocument Build(IReadOnlyList<PartResult> parts, bool diarization); const long MergeGapMs = 2000; }`

Kurallar:
- **Konuşmacı anahtarı:** Her parçada Azure `speaker` değerleri ilk görünme sırasına göre 1..n numaralanır. Tek parça → anahtar `S{n}`, ad `Konuşmacı {n}`. Çok parça → anahtar `P{p}-S{n}`, ad `P{p}-Konuşmacı {n}`.
- **Speaker'sız phrase** (kişi ayrımı kapalıysa ya da Azure alanı vermediyse) → `S1` / `P{p}-S1`.
- **Zaman:** `StartMs = OffsetMs + phrase.Offset`, `EndMs = StartMs + phrase.Duration`.
- **Birleştirme:** Aynı anahtar ve `next.StartMs - prev.EndMs < MergeGapMs` → tek blok; metinler tek boşlukla birleşir. Boş/whitespace metinli phrase atlanır.
- **Sıralama ve id:** Bloklar `StartMs`'e göre sıralanır. Id'ler `b00001`, `b00002`, … sırayla.
- **Uyarılar:**
  - Kişi ayrımı açık, ≥ 1 blok ve tek farklı anahtar → `singleSpeaker`.
  - `parts.Count > 1` → `splitIntoParts` (mesajda parça sayısı).
  - 0 blok → `noSpeech`, ve bu durumda `singleSpeaker` yok.
  - Mesajlar Global Constraints'teki metinler.

- [ ] **Step 1: Failing testler**

```csharp
static AzurePhrase P(long off, long dur, string text, int? spk) => new(off, dur, text, spk, 0.9);
static PartResult Part(int i, long offset, params AzurePhrase[] ps) => new(i, offset, new AzureTranscribeResult(0, ps));

[Fact] public void Maps_speakers_by_first_appearance_and_merges_close_phrases()
{
    var doc = TranscriptBuilder.Build([Part(1, 0, P(0, 1000, "Merhaba.", 3), P(1500, 1000, "Nasılsın?", 3), P(3000, 1000, "İyiyim.", 0))], true);
    Assert.Equal(2, doc.Blocks.Count);
    Assert.Equal(new TranscriptBlock("b00001", 0, 2500, "S1", "Merhaba. Nasılsın?"), doc.Blocks[0]);
    Assert.Equal("S2", doc.Blocks[1].SpeakerKey);
    Assert.Equal("Konuşmacı 1", doc.Speakers["S1"]); Assert.Equal("Konuşmacı 2", doc.Speakers["S2"]);
    Assert.Empty(doc.Warnings);
}

[Fact] public void Gap_of_2_seconds_or_more_starts_new_block()
{ var doc = TranscriptBuilder.Build([Part(1, 0, P(0, 1000, "A.", 1), P(3000, 500, "B.", 1))], true); Assert.Equal(2, doc.Blocks.Count); }

[Fact] public void Single_speaker_with_diarization_adds_warning()
{ var doc = TranscriptBuilder.Build([Part(1, 0, P(0, 1000, "Tek kişi.", 1))], true);
  Assert.Equal("singleSpeaker", doc.Warnings.Single().Code); }

[Fact] public void Single_speaker_without_diarization_has_no_warning()
{ var doc = TranscriptBuilder.Build([Part(1, 0, P(0, 1000, "Metin.", null))], false);
  Assert.Empty(doc.Warnings); Assert.Equal("S1", doc.Blocks[0].SpeakerKey); }

[Fact] public void Multi_part_shifts_offsets_prefixes_speakers_and_warns()
{
    var doc = TranscriptBuilder.Build([Part(1, 0, P(0, 1000, "Bir.", 1), P(5000, 1000, "İki.", 2)), Part(2, 1_800_000, P(1000, 1000, "Üç.", 1))], true);
    Assert.Equal(1_801_000, doc.Blocks[2].StartMs);
    Assert.Equal("P2-S1", doc.Blocks[2].SpeakerKey); Assert.Equal("P2-Konuşmacı 1", doc.Speakers["P2-S1"]);
    Assert.Equal("Kayıt 2 parçaya bölündü; parçalar arasında konuşmacı numaraları eşleşmeyebilir.", doc.Warnings.Single(w => w.Code == "splitIntoParts").Message);
}

[Fact] public void Zero_phrases_yields_empty_blocks_and_noSpeech_warning()
{ var doc = TranscriptBuilder.Build([Part(1, 0)], true);
  Assert.Empty(doc.Blocks); Assert.Equal("noSpeech", doc.Warnings.Single().Code); }
```

- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: Modelleri ve `Build`'i yaz.**
- [ ] **Step 4: PASS.**
- [ ] **Step 5: Commit** `feat(backend): build speaker-blocked transcript from Azure phrases`

---

### Task 6: TranscriptStore (dosya tabanlı depolama)

**Files:**
- Create: `backend/src/SmartTranscribe.Api/Transcripts/TranscriptStore.cs`
- Modify: `TranscriptModels.cs` (`TranscriptMeta`)
- Test: `TranscriptStoreTests.cs`

**Interfaces:**
- Consumes: `StorageOptions` (Task 1), modeller (Task 2, 3, 5)
- Produces:
  - `TranscriptMeta` record:
    - `Guid Id`, `string Name` (uzantısız dosya adı), `string OriginalFileName`, `DateTimeOffset CreatedAt`
    - `JobStatus Status`, `FailureKind? FailureKind`, `string? ErrorMessage`
    - `TranscriptionSettings Settings`
    - `double? DurationSeconds`, `decimal? EstimatedCostUsd`
    - `string? AudioFileName`, `string? UploadFileName`, `string? ChunkPlanSignature`
    - `int PartsTotal`, `int PartsDone`, `DateTimeOffset UpdatedAt`
  - `class TranscriptStore(IOptions<StorageOptions>, IHostEnvironment)`:
    - `Task<TranscriptMeta> CreateAsync(string originalFileName, Stream upload, TranscriptionSettings settings, CancellationToken ct)`: upload'ı `{folder}/upload{ext}`'e yazar; `Status=Queued`.
    - `Task<TranscriptMeta?> GetMetaAsync(Guid id, CancellationToken ct)`
    - `Task SaveMetaAsync(TranscriptMeta meta, CancellationToken ct)`: `UpdatedAt` set eder.
    - `Task<IReadOnlyList<TranscriptMeta>> ListAsync(CancellationToken ct)`: `CreatedAt` azalan; okunamayan/bozuk `meta.json` atlanır ve loglanır.
    - `Task<TranscriptDocument?> GetDocumentAsync(Guid id, CancellationToken ct)` / `Task SaveDocumentAsync(Guid id, TranscriptDocument doc, CancellationToken ct)`
    - `Task SaveRawPartAsync(Guid id, int partIndex, string rawJson, CancellationToken ct)` → `azure-raw-p{n}.json`
    - `Task<string?> ReadRawPartAsync(Guid id, int partIndex, CancellationToken ct)`
    - `void DeleteRawParts(Guid id)`, `void DeleteDocument(Guid id)`
    - `string FolderOf(Guid id)`, `Task DeleteAsync(Guid id, CancellationToken ct)` (klasörü siler)

Tüm JSON yazımları atomik: `{file}.tmp`'ye yaz, `File.Move(tmp, file, overwrite: true)`. Klasör: `{Root}/transcripts/{id:N}`.

- [ ] **Step 1: Failing testler** (her test geçici root)

```csharp
[Fact] public async Task Create_writes_upload_and_queued_meta()
{ var m = await store.CreateAsync("Eli 3.m4a", new MemoryStream([1, 2, 3]), settings, ct);
  Assert.Equal("Eli 3", m.Name); Assert.Equal(JobStatus.Queued, m.Status);
  Assert.Equal([1, 2, 3], await File.ReadAllBytesAsync(Path.Combine(store.FolderOf(m.Id), m.UploadFileName!)));
  Assert.Equal(m.Id, (await store.GetMetaAsync(m.Id, ct))!.Id); }

[Fact] public async Task List_is_newest_first_and_skips_corrupt_meta()
{ var a = await store.CreateAsync("a.m4a", Stream.Null, settings, ct); await Task.Delay(10);
  var b = await store.CreateAsync("b.m4a", Stream.Null, settings, ct);
  var bad = Directory.CreateDirectory(Path.Combine(root, "transcripts", Guid.NewGuid().ToString("N")));
  await File.WriteAllTextAsync(Path.Combine(bad.FullName, "meta.json"), "{not json");
  Assert.Equal([b.Id, a.Id], (await store.ListAsync(ct)).Select(m => m.Id)); }

[Fact] public async Task Document_round_trips_with_turkish_text()
{ var doc = new TranscriptDocument([new("b00001", 0, 1000, "S1", "Şöyle güzel ığdır")], new Dictionary<string, string> { ["S1"] = "Ünal Bey" }, []);
  await store.SaveDocumentAsync(id, doc, ct); var back = await store.GetDocumentAsync(id, ct);
  Assert.Equal(doc.Blocks, back!.Blocks); Assert.Equal("Ünal Bey", back.Speakers["S1"]); }

[Fact] public async Task Raw_parts_save_read_and_delete()
{ await store.SaveRawPartAsync(id, 2, "{\"x\":1}", ct); Assert.Equal("{\"x\":1}", await store.ReadRawPartAsync(id, 2, ct));
  store.DeleteRawParts(id); Assert.Null(await store.ReadRawPartAsync(id, 2, ct)); }
```

- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: Implement et.** JSON seçenekleri Program.cs'teki ile aynı (paylaşılan `static JsonSerializerOptions AppJson.Options`). Türkçe karakterler kaçışsız yazılır (`JavaScriptEncoder.UnsafeRelaxedJsonEscaping`; sadece diske yazım için).
- [ ] **Step 4: PASS.**
- [ ] **Step 5: Commit** `feat(backend): add file-based transcript store`

---

### Task 7: İş hattı (pipeline), kuyruk, işçi ve açılışta kurtarma

**Files:**
- Create: `backend/src/SmartTranscribe.Api/Jobs/TranscriptionQueue.cs`, `TranscriptionPipeline.cs`, `TranscriptionWorker.cs`
- Modify: `Program.cs` (DI kayıtları)
- Test: `TranscriptionPipelineTests.cs`, `TranscriptionWorkerTests.cs`

**Interfaces:**
- Consumes: `IAudioTools`, `ChunkPlanner` (Task 2), `ITranscriptionClient`, `TranscriptionException`, `FailureMessages` (Task 3), `TranscriptBuilder` (Task 5), `TranscriptStore` (Task 6), `AzureSpeechOptions`, `TranscriptionOptions`
- Produces:
  - `class TranscriptionQueue { void Enqueue(Guid id); IAsyncEnumerable<Guid> ReadAllAsync(CancellationToken ct); }`: singleton, unbounded `Channel<Guid>`.
  - `class TranscriptionPipeline { Task RunAsync(Guid id, CancellationToken ct); }`: scoped.
  - `class TranscriptionWorker : BackgroundService`. `ExecuteAsync` başında kurtarma yapar (`Queued/Converting/Transcribing` → `Queued` olarak kaydet + enqueue, `CreatedAt` sırasıyla). Sonra kuyruğu tek tek işler; her iş için yeni scope açar.

`RunAsync` adımları:
1. Meta yoksa çık.
2. **Dönüştürme:** `UploadFileName` varsa `Status=Converting` kaydet → `ProbeDurationAsync` → `ConvertForTranscriptionAsync(upload, folder)`. Sonra:
   - `DurationSeconds`, `EstimatedCostUsd = round(hours × price, 4)`, `AudioFileName` set edilir.
   - Upload silinir, `UploadFileName = null`.
   - `AudioProcessingException` → `Failed`, `Conversion`; upload silinir.
3. **Yapılandırma kontrolü:** `AzureSpeechOptions.IsConfigured` değilse `Failed`, `NotConfigured`.
4. **Plan:** `plan = ChunkPlanner.Plan(duration, Settings, options)`. Meta'daki imza farklıysa `DeleteRawParts` ve yeni imzayı kaydet.
5. **Döküm:** `Status=Transcribing`, `PartsTotal`, `PartsDone` = diskte olan ham parça sayısı. Her chunk için:
   - Ham parça diskte varsa ondan ayrıştır.
   - Yoksa: tek parçaysa audio dosyasını, değilse `ExtractSegmentAsync` ile `{folder}/part-{n}.{ext}` geçici dosyasını gönder.
   - Ham JSON'u kaydet, geçici dosyayı sil, `PartsDone++` kaydet.
6. **Bitiş:** `TranscriptBuilder.Build(parts, Settings.Diarization)` → `SaveDocumentAsync` → `Status=Ready`, `FailureKind=null`, `ErrorMessage=null`.
7. **Hatalar:**
   - `TranscriptionException` → `Failed` + `Kind` + `UserMessage`.
   - Beklenmeyen hata → `Failed`, `Permanent`, `FailureMessages.For(Permanent, ex.Message)`; loglanır.
   - `OperationCanceledException` (kapanış) → meta olduğu gibi kalır; açılışta kurtarılır.

- [ ] **Step 1: Failing testler.** Sahte `IAudioTools` (gerçek dosya yazmayan, süreyi testten alan) ve sahte `ITranscriptionClient` (çağrıları sayan, programlanabilir cevap/hata) ile; gerçek `TranscriptStore` geçici root'ta.

```csharp
[Fact] public async Task Happy_path_converts_transcribes_and_marks_ready()
{ fakeAudio.Duration = TimeSpan.FromMinutes(6); fakeClient.Returns(Phrases(("Merhaba.", 1), ("Selam.", 2)));
  var id = await CreateJob(); await pipeline.RunAsync(id, ct);
  var m = (await store.GetMetaAsync(id, ct))!;
  Assert.Equal(JobStatus.Ready, m.Status); Assert.Equal(0.01m, m.EstimatedCostUsd); Assert.Null(m.UploadFileName);
  Assert.Equal(2, (await store.GetDocumentAsync(id, ct))!.Speakers.Count); }

[Fact] public async Task Corrupt_upload_fails_with_conversion_kind_and_removes_upload()
{ fakeAudio.ThrowOnProbe = true; var id = await CreateJob(); await pipeline.RunAsync(id, ct);
  var m = (await store.GetMetaAsync(id, ct))!;
  Assert.Equal((JobStatus.Failed, FailureKind.Conversion), (m.Status, m.FailureKind));
  Assert.Empty(Directory.GetFiles(store.FolderOf(id), "upload*")); }

[Fact] public async Task Diarization_failure_marks_failed_with_turkish_message()
{ fakeClient.Throws(new TranscriptionException(FailureKind.DiarizationFailed, FailureMessages.For(FailureKind.DiarizationFailed)));
  var id = await CreateJob(); await pipeline.RunAsync(id, ct); var m = (await store.GetMetaAsync(id, ct))!;
  Assert.Equal(FailureKind.DiarizationFailed, m.FailureKind); Assert.Equal("Kişi ayrımı bu kayıtta başarısız oldu.", m.ErrorMessage); }

[Fact] public async Task Not_configured_fails_without_calling_azure()
{ azureOptions.Key = ""; var id = await CreateJob(); await pipeline.RunAsync(id, ct);
  Assert.Equal(FailureKind.NotConfigured, (await store.GetMetaAsync(id, ct))!.FailureKind); Assert.Equal(0, fakeClient.Calls); }

[Fact] public async Task Resume_skips_parts_already_on_disk()
{ fakeAudio.Duration = TimeSpan.FromMinutes(65); var id = await CreateJob(settings with { ChunkMinutes = 30 });
  fakeClient.ThrowOnCall(2, new TranscriptionException(FailureKind.Transient, "x"));
  await pipeline.RunAsync(id, ct); Assert.Equal(JobStatus.Failed, (await store.GetMetaAsync(id, ct))!.Status);
  fakeClient.Reset(); await pipeline.RunAsync(id, ct);
  Assert.Equal(JobStatus.Ready, (await store.GetMetaAsync(id, ct))!.Status); Assert.Equal(2, fakeClient.Calls); } // parts 2 and 3 only

[Fact] public async Task Changing_plan_discards_old_raw_parts()
{ /* run once single-part → Ready; then set Settings.ChunkMinutes=30 with 65-min duration and rerun → 3 calls, signature "fixed30" */ }
```

`TranscriptionWorkerTests`:

```csharp
[Fact] public async Task Recovery_requeues_unfinished_jobs()
{ var a = await SeedMeta(JobStatus.Transcribing); var b = await SeedMeta(JobStatus.Ready); var c = await SeedMeta(JobStatus.Queued);
  await worker.RecoverAsync(ct);
  Assert.Equal([a, c], queue.Drain()); Assert.Equal(JobStatus.Queued, (await store.GetMetaAsync(a, ct))!.Status); }
```

(`RecoverAsync(CancellationToken)` internal ve test edilebilir; `ExecuteAsync` onu çağırır.)

- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: Implement et.** Worker kuyruktaki her iş için `using var scope = services.CreateScope()`. Pipeline'daki istisnalar zaten yakalanıyor; worker'ın kendisi asla çökmemeli (en dışta catch + log).
- [ ] **Step 4: PASS.**
- [ ] **Step 5: Commit** `feat(backend): add transcription pipeline, queue, worker and recovery`

---

### Task 8: HTTP API uç noktaları

**Files:**
- Create: `backend/src/SmartTranscribe.Api/Transcripts/TranscriptEndpoints.cs`
- Modify: `Program.cs` (`app.MapTranscriptEndpoints()`)
- Test: `TranscriptEndpointsTests.cs` (`WebApplicationFactory`, `Azure:Speech:UseFake=true`, `Storage:Root` geçici klasör, `Transcription:RetryBaseDelay=00:00:00`)

**Interfaces:**
- Consumes: Task 6 store, Task 7 queue, modeller.
- Produces (frontend'in kullanacağı sözleşme):
  - `TranscriptSummary` (DTO):
    - `id`, `name`, `createdAt`, `status`, `failureKind?`, `errorMessage?`
    - `durationSeconds?`, `estimatedCostUsd?`, `partsTotal`, `partsDone`
    - `settings { diarization, style, phrases, chunkMinutes? }`
  - `TranscriptDetail` = `TranscriptSummary` + `document?: TranscriptDocument` + `audioUrl?: string`
  - `POST /api/transcripts` — multipart: `file` (zorunlu), `diarization` (bool, varsayılan true), `style` (`clean`|`verbatim`, varsayılan clean), `phrases` (string; virgül/yeni satırla ayrılır, trim, boşlar atılır, en fazla 500 öğe). → **202** + `TranscriptSummary`, işi enqueue eder. Dosya yoksa ya da boşsa → 400.
  - `GET /api/transcripts` → `TranscriptSummary[]`
  - `GET /api/transcripts/{id}` → `TranscriptDetail` | 404
  - `PUT /api/transcripts/{id}/document` — body `{ speakers: { [key]: name }, blocks: [{ id, speakerKey, text }] }`. Sadece mevcut blokların `speakerKey`/`text` alanları ve konuşmacı adları güncellenir; zaman ve sıra değişmez.
    - Status ≠ Ready → **409**.
    - Bilinmeyen blok id, `speakers`'ta olmayan `speakerKey` ya da boş konuşmacı adı → **400**.
    - Başarılıysa **204**.
  - `POST /api/transcripts/{id}/retry` — body `{ mode: "same" | "chunked" | "noDiarization" }`.
    - Status `Queued/Converting/Transcribing` → **409**.
    - Ayarlar: `chunked` → `ChunkMinutes=30, Diarization=true`; `noDiarization` → `Diarization=false, ChunkMinutes=null`; `same` → değişmez.
    - `DeleteDocument`, `Status=Queued`, hata alanları temizlenir, enqueue. → **202** + summary.
  - `DELETE /api/transcripts/{id}` → işleniyorsa **409**, değilse **204**.
  - `GET /api/transcripts/{id}/audio` → `Results.File(path, "audio/flac" | "audio/mpeg", enableRangeProcessing: true)` | 404

- [ ] **Step 1: Failing testler**

```csharp
[Fact] public async Task Upload_returns_202_and_job_reaches_ready_with_fake_client()
{ var resp = await client.PostAsync("/api/transcripts", Multipart("Eli 3.m4a", await TestAudio.BytesAsync(TimeSpan.FromSeconds(3)), phrases: "Ünal Bey, Eli"));
  Assert.Equal(HttpStatusCode.Accepted, resp.StatusCode);
  var s = await resp.Content.ReadFromJsonAsync<JsonElement>(); var id = s.GetProperty("id").GetGuid();
  Assert.Equal(["Ünal Bey", "Eli"], s.GetProperty("settings").GetProperty("phrases").EnumerateArray().Select(e => e.GetString()));
  var detail = await PollUntil(id, "ready");
  Assert.True(detail.GetProperty("document").GetProperty("blocks").GetArrayLength() > 0); }

[Fact] public async Task Upload_without_file_returns_400() { /* empty multipart → 400 */ }

[Fact] public async Task Update_document_renames_speaker_and_reassigns_block()
{ var id = await ReadyJob(); var doc = await GetDocument(id);
  var body = new { speakers = new Dictionary<string, string> { ["S1"] = "Ünal Bey", ["S2"] = "Eli" },
                   blocks = new[] { new { id = "b00001", speakerKey = "S2", text = "Düzeltildi." } } };
  Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync($"/api/transcripts/{id}/document", body)).StatusCode);
  var after = await GetDocument(id);
  Assert.Equal("S2", after.Blocks[0].SpeakerKey); Assert.Equal("Düzeltildi.", after.Blocks[0].Text); Assert.Equal("Ünal Bey", after.Speakers["S1"]);
  Assert.Equal(doc.Blocks[0].StartMs, after.Blocks[0].StartMs); }

[Fact] public async Task Update_document_rejects_unknown_speaker_key()
{ /* speakerKey = "S9" → 400 */ }

[Fact] public async Task Update_document_returns_409_when_not_ready()
{ var id = await SeedMeta(JobStatus.Transcribing); /* PUT → 409 */ }

[Fact] public async Task Retry_chunked_sets_30_minute_chunks_and_requeues()
{ var id = await FailedJob(FailureKind.DiarizationFailed);
  var s = await (await client.PostAsJsonAsync($"/api/transcripts/{id}/retry", new { mode = "chunked" })).Content.ReadFromJsonAsync<JsonElement>();
  Assert.Equal(30, s.GetProperty("settings").GetProperty("chunkMinutes").GetInt32()); Assert.Equal("queued", s.GetProperty("status").GetString()); }

[Fact] public async Task Retry_while_processing_returns_409() { }

[Fact] public async Task Audio_supports_range_requests()
{ var id = await ReadyJob(); var req = new HttpRequestMessage(HttpMethod.Get, $"/api/transcripts/{id}/audio"); req.Headers.Range = new(0, 99);
  var resp = await client.SendAsync(req); Assert.Equal(HttpStatusCode.PartialContent, resp.StatusCode); Assert.Equal("audio/flac", resp.Content.Headers.ContentType!.MediaType); }

[Fact] public async Task Delete_removes_folder() { }
```

- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: Implement et.** Upload, `IFormFile.OpenReadStream()` ile store'a akıtılır. Antiforgery gerekmez (localhost, kimlik doğrulama yok); `DisableAntiforgery()`. Hata cevapları `Results.Problem(detail: türkçe mesaj, statusCode)`.
- [ ] **Step 4: PASS.**
- [ ] **Step 5: Commit** `feat(backend): add transcript REST endpoints`

---

### Task 9: Dışa aktarım (TXT, SRT, DOCX)

**Files:**
- Create: `backend/src/SmartTranscribe.Api/Export/TimeFormat.cs`, `TranscriptExporters.cs`
- Modify: `TranscriptEndpoints.cs` (`GET /api/transcripts/{id}/export?format=txt|srt|docx`)
- Test: `TimeFormatTests.cs`, `TranscriptExportersTests.cs`, `TranscriptEndpointsTests.cs` (+ export testleri)

**Interfaces:**
- Consumes: `TranscriptDocument`, `TranscriptMeta`
- Produces:
  - `static class TimeFormat { static string Clock(long ms) /* "00:03:12" */; static string Srt(long ms) /* "00:03:12,450" */; }`
  - `static class TranscriptExporters`:
    - `static string ToTxt(TranscriptDocument d)`
    - `static string ToSrt(TranscriptDocument d)`
    - `static byte[] ToDocx(TranscriptMeta m, TranscriptDocument d)`
  - Export uç noktası:
    - İçerik türleri: `text/plain; charset=utf-8`, `application/x-subrip; charset=utf-8`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`.
    - Dosya adı `{meta.Name}.{ext}` (`Content-Disposition` içinde `filename*=UTF-8''...`). TXT/SRT UTF-8 BOM'lu (Windows Not Defteri için).
    - Status ≠ Ready → 409; bilinmeyen format → 400.

Format:
- **TXT:** Blok başına `[{Clock(start)}] {ad}: {metin}`, bloklar arası boş satır, `\r\n`.
- **SRT:** Sıra no (1'den), `{Srt(start)} --> {Srt(end)}`, `{ad}: {metin}`, boş satır.
- **DOCX:**
  - Başlık paragrafı (Heading1): `meta.Name`.
  - Bilgi satırı: `Tarih: {CreatedAt yerel dd.MM.yyyy HH:mm} · Süre: {Clock(duration)}`.
  - Her blok bir paragraf: `[{Clock}] ` + **kalın** `{ad}:` + ` {metin}`.

- [ ] **Step 1: Failing testler**

```csharp
[Theory] [InlineData(0, "00:00:00")] [InlineData(192_450, "00:03:12")] [InlineData(7_265_000, "02:01:05")]
public void Clock(long ms, string expected) => Assert.Equal(expected, TimeFormat.Clock(ms));

[Fact] public void Srt_time_has_milliseconds() => Assert.Equal("00:03:12,450", TimeFormat.Srt(192_450));

static readonly TranscriptDocument Doc = new(
    [new("b00001", 192_450, 195_000, "S1", "Merhaba."), new("b00002", 196_000, 198_500, "S2", "Buyurun.")],
    new Dictionary<string, string> { ["S1"] = "Ünal Bey", ["S2"] = "Eli" }, []);

[Fact] public void Txt_format()
    => Assert.Equal("[00:03:12] Ünal Bey: Merhaba.\r\n\r\n[00:03:16] Eli: Buyurun.\r\n", TranscriptExporters.ToTxt(Doc));

[Fact] public void Srt_format()
    => Assert.Equal("1\r\n00:03:12,450 --> 00:03:15,000\r\nÜnal Bey: Merhaba.\r\n\r\n2\r\n00:03:16,000 --> 00:03:18,500\r\nEli: Buyurun.\r\n", TranscriptExporters.ToSrt(Doc));

[Fact] public void Docx_contains_bold_speaker_and_text()
{ using var ms = new MemoryStream(TranscriptExporters.ToDocx(meta, Doc)); using var w = WordprocessingDocument.Open(ms, false);
  var body = w.MainDocumentPart!.Document.Body!;
  Assert.Contains(body.Descendants<Run>(), r => r.InnerText == "Ünal Bey:" && r.RunProperties?.Bold != null);
  Assert.Contains("Merhaba.", body.InnerText); }
```

Endpoint testi: `Export_sets_utf8_filename`. Adı `Ünal Bey görüşme` olan Ready bir iş için `GET ...export?format=txt` → `Content-Disposition` içinde `filename*=UTF-8''%C3%9Cnal%20Bey%20g%C3%B6r%C3%BC%C5%9Fme.txt` var ve gövde UTF-8 BOM ile başlıyor.

- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: Implement et** (`DocumentFormat.OpenXml` paketi).
- [ ] **Step 4: PASS.**
- [ ] **Step 5: Commit** `feat(backend): export transcripts as TXT, SRT and DOCX`

---

### Task 10: Frontend iskeleti, koyu tema, lisans, API servisi

Başlamadan önce `angular-new-app` ve `angular-developer` skill'lerini, PrimeNG için `primeng` MCP'sini kullan. KuyumSmart desenine bak: `C:\Users\zorka\Desktop\Store\Codes\Noktacode\KuyumSmart\KuyumSmart-Saas\src\angular\src\app\app.config.ts`, `core/theme/kuyum-preset.ts`, `styles.css`.

**Files:**
- Create: `frontend/` (ng new), `frontend/proxy.conf.json`, `frontend/src/environments/license.local.example.ts`, `frontend/src/environments/license.local.ts` (gitignore)
- Create: `frontend/src/app/core/theme/smart-preset.ts`, `core/api/models.ts`, `core/api/transcripts-api.ts`, `core/format/time.ts`
- Modify: `frontend/src/app/app.config.ts`, `app.ts`, `app.routes.ts`, `styles.css`, `index.html`, `angular.json` (port 4310, proxy), `tsconfig.json` (path alias `@core/*`, `@features/*`)
- Test: `core/format/time.spec.ts`, `core/api/transcripts-api.spec.ts`

**Interfaces:**
- Consumes: Task 8 ve 9 HTTP sözleşmesi.
- Produces:
  - `models.ts`: Task 8 DTO'larının birebir TS tipleri:
    - `JobStatus = 'queued' | 'converting' | 'transcribing' | 'ready' | 'failed'`
    - `FailureKind = 'diarizationFailed' | 'transient' | 'auth' | 'permanent' | 'conversion' | 'notConfigured'`
    - `RetryMode = 'same' | 'chunked' | 'noDiarization'`
    - `TranscriptSummary`, `TranscriptDetail`, `TranscriptDocument`, `TranscriptBlock`, `TranscriptWarning`, `DocumentUpdate`, `Health`
  - `TranscriptsApi` (providedIn root):
    - `health(): Observable<Health>`, `list(): Observable<TranscriptSummary[]>`, `get(id): Observable<TranscriptDetail>`
    - `upload(file: File, opts: { diarization: boolean; style: 'clean' | 'verbatim'; phrases: string }): Observable<HttpEvent<TranscriptSummary>>` (reportProgress)
    - `updateDocument(id, body: DocumentUpdate): Observable<void>`, `retry(id, mode: RetryMode): Observable<TranscriptSummary>`, `delete(id): Observable<void>`
    - `audioUrl(id): string`, `exportUrl(id, format: 'txt' | 'srt' | 'docx'): string`
  - `formatClock(ms: number): string`: `"00:03:12"` (backend `TimeFormat.Clock` ile aynı).
  - `STATUS_LABELS: Record<JobStatus, string>`: Global Constraints'teki Türkçe etiketler.

- [ ] **Step 1: Uygulamayı oluştur**

  `ng new smart-transcribe --directory frontend --style css --ssr false --routing --skip-git --package-manager npm` (Angular CLI 22'nin sorduğu diğer seçenekler: zoneless evet, AI config hayır). Sonra `npm i primeng@^22 @primeuix/themes@^3 primeicons tailwindcss-primeui` ve `npm i -D tailwindcss@^4 @tailwindcss/postcss postcss`.

- [ ] **Step 2: Tema ve yapılandırma**
  - `smart-preset.ts`: `definePreset(Aura, { semantic: { primary: '{indigo.*}' ramp ... } })`. Renk seçimi frontend-design skill'iyle yapılır, ham hex yok.
  - `app.config.ts`:
    - `provideHttpClient(withXhr())`, `provideRouter(routes, withComponentInputBinding())`.
    - `providePrimeNG({ ripple: true, license: PRIMEUI_LICENSE, overlayAppendTo: 'body', theme: { preset: SmartPreset, options: { darkModeSelector: '.dark', cssLayer: { name: 'primeng', order: 'theme, base, primeng' } } } })`.
    - `MessageService`, `ConfirmationService`.
  - `index.html`: `<html lang="tr" class="dark">`.
  - `styles.css`: KuyumSmart'taki gibi `@layer primeicons; @import 'tailwindcss'; @import 'tailwindcss-primeui'; @import 'primeicons/primeicons.css' layer(primeicons); @custom-variant dark (&:where(.dark, .dark *));`, `body` arka planı tema token'ından.
  - `license.local.ts`: `export const PRIMEUI_LICENSE = '<KuyumSmart environment.ts primeUiLicenseKey değeri>';`. Örnek dosyada boş string.
  - `proxy.conf.json`: `{ "/api": { "target": "http://localhost:5080", "secure": false } }`.

- [ ] **Step 3: Failing testler**

```ts
describe('formatClock', () => {
  it.each([[0, '00:00:00'], [192_450, '00:03:12'], [7_265_000, '02:01:05']])('%i → %s', (ms, s) => expect(formatClock(ms)).toBe(s));
});

describe('TranscriptsApi', () => {
  it('uploads multipart with options', () => {
    api.upload(new File(['x'], 'Eli 3.m4a'), { diarization: true, style: 'clean', phrases: 'Ünal Bey' }).subscribe();
    const req = http.expectOne('/api/transcripts');
    const body = req.request.body as FormData;
    expect(req.request.method).toBe('POST');
    expect((body.get('file') as File).name).toBe('Eli 3.m4a');
    expect(body.get('diarization')).toBe('true'); expect(body.get('style')).toBe('clean'); expect(body.get('phrases')).toBe('Ünal Bey');
    expect(req.request.reportProgress).toBe(true);
  });
  it('builds export url', () => expect(api.exportUrl('abc', 'docx')).toBe('/api/transcripts/abc/export?format=docx'));
});
```

- [ ] **Step 4: FAIL gör.** Run: `npm test --prefix frontend -- --watch=false`
- [ ] **Step 5: Kodu yaz.**
- [ ] **Step 6: PASS ve build.** Run: `npm test --prefix frontend -- --watch=false` ve `npm run build --prefix frontend`. Expected: ikisi de başarılı.
- [ ] **Step 7: Kontrol.** `git status` çıktısında `license.local.ts` görünmemeli.
- [ ] **Step 8: Commit** `feat(frontend): scaffold Angular 22 + PrimeNG dark theme and API client`

---

### Task 11: Ana ekran — yükleme ve geçmiş

`frontend-design` skill'ini bu task'ın başında yükle. Hedef: özenli, modern, jenerik admin paneli görünmeyen bir arayüz. Uygulama shell'i (başlık/marka alanı + Azure ayarlı değil uyarı bandı) da burada.

**Files:**
- Create: `frontend/src/app/features/home/home.page.ts`, `upload-panel.ts`, `history-list.ts` (+ spec'ler)
- Modify: `app.ts` (shell: üst bar "SmartTranscribe", `health().azureConfigured === false` ise kalıcı uyarı bandı: `Azure anahtarı ayarlanmamış. README'deki kurulum adımlarına bakın.`), `app.routes.ts` (`''` → HomePage, `'t/:id'` → TranscriptPage lazy)

**Interfaces:**
- Consumes: `TranscriptsApi`, `models.ts`, `STATUS_LABELS`, `formatClock` (Task 10)
- Produces: `/t/:id` rotasına yönlendirme (upload başarılı olunca).

Davranış:
- **UploadPanel:**
  - Büyük sürükle-bırak alanı (tıklayınca dosya seçimi). Kabul: `.m4a,.mp3,.wav,.aac,.ogg,.opus,.amr,.3gp,.flac,.mp4,.webm`.
  - Ayarlar: "Kişi ayrımı" toggle (varsayılan açık), "Metin stili" seçimi (`Temiz` = clean varsayılan / `Birebir` = verbatim), "İsimler ve terimler" textarea (placeholder `Ünal Bey, Eli, KuyumSmart`).
  - Yükleme sırasında yüzde ilerleme çubuğu. 202 gelince `/t/{id}`'ye gider.
  - 1 GB üstü dosya istemcide reddedilir: toast `Dosya 1 GB'tan büyük olamaz.`
- **HistoryList:**
  - Kartlar/satırlar: ad, tarih (`dd.MM.yyyy HH:mm`, `tr-TR`), süre (`formatClock`), durum etiketi (renkli `p-tag`; `transcribing` iken `PartsDone/PartsTotal`), tahmini maliyet (`~$0.0100`).
  - Tıklayınca `/t/{id}`. Sil butonu `p-confirmdialog` ile onay ister.
  - Liste boşsa boş durum metni: `Henüz döküm yok. İlk kaydını yukarı bırak.`
- **Polling:** Listede `queued|converting|transcribing` durumunda iş varken 2 sn'de bir `list()` yenilenir, yoksa durur.

- [ ] **Step 1: Failing testler** (`HttpTestingController` + fake timers)

```ts
it('polls every 2s only while a job is in progress', async () => {
  // first list() → [ {status:'transcribing'} ]; advance 2000ms → second request; respond [ {status:'ready'} ]; advance 4000ms → no more requests
});
it('rejects files over 1 GB without calling the API', () => { /* select File with size 1GB+1 → no /api/transcripts request, toast shown */ });
it('navigates to /t/:id after upload completes', () => { /* flush HttpResponse 202 {id:'abc'} → router.navigate(['/t','abc']) */ });
it('shows empty state text when list is empty', () => { /* expect text 'Henüz döküm yok. İlk kaydını yukarı bırak.' */ });
```

- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: Implement et.**
  - Okumalar `rxResource`; komutlar `await lastValueFrom(...)`. Upload, ilerleme olaylarını dinlemek için doğrudan `subscribe` eder.
  - Signal tabanlı, `OnPush`, standalone.
  - Değer okuma `resource.hasValue() ? resource.value() : fallback`; hata durumunda `value()` atar, o yüzden doğrudan çağırma.
- [ ] **Step 4: PASS + build.**
- [ ] **Step 5: Görsel kontrol.** Backend'i `UseFake=true` ile başlat:
  - `$env:Azure__Speech__UseFake="true"; dotnet run --project backend/src/SmartTranscribe.Api`
  - `npm start --prefix frontend`

  Playwright MCP ile `http://localhost:4310`'u aç, ekran görüntüsü al. `Eli 3.m4a`'yı **kopyalayıp** scratchpad'den yükle ve akışı kontrol et.
- [ ] **Step 6: Commit** `feat(frontend): home page with upload and history`

---

### Task 12: Döküm ekranı — okuma, oynatıcı, durum/uyarı, dışa aktarma

**Files:**
- Create: `frontend/src/app/features/transcript/transcript.page.ts`, `transcript-state.ts`, `audio-bar.ts`, `block-item.ts`, `status-panel.ts`, `speaker-colors.ts` (+ spec'ler)

**Interfaces:**
- Consumes: `TranscriptsApi`, modeller (Task 10)
- Produces:
  - `TranscriptState` (component-level injectable, Task 13 de kullanır):
    - `detail: Signal<TranscriptDetail | undefined>`, `blocks: Signal<TranscriptBlock[]>`, `speakers: Signal<Record<string, string>>`
    - `activeBlockId: Signal<string | null>`, `setCurrentTime(ms: number): void`
    - `retry(mode: RetryMode): Promise<void>`, `reload(): void`
  - `speakerColor(name: string, orderedNames: string[]): string`: konuşmacı **adına** göre renk (aynı ad → aynı renk; spec 5.5'teki parça eşleştirmesi bu sayede çalışır). Palet 8 renk, tema token'ı/Tailwind sınıfı, döngüsel.

Davranış:
- **Durum ve yenileme:** `queued|converting|transcribing` iken 2 sn'de bir `get(id)`. Durum paneli adımları gösterir (Kuyrukta → Dönüştürülüyor → Yazıya dökülüyor (n/m) → Hazır).
- **Başarısız:** `errorMessage` ve `failureKind`'e göre butonlar:
  - `diarizationFailed` → `30 dakikalık parçalarla tekrar dene` (chunked) + `Kişi ayrımı olmadan tekrar dene` (noDiarization).
  - `transient|permanent|auth|notConfigured` → `Tekrar dene` (same).
  - `conversion` → buton yok (dosya yeniden yüklenmeli), metin: `Dosyayı yeniden yükleyin.`
- **Uyarılar:**
  - `singleSpeaker` → sarı `p-message` + aynı iki diarization butonu.
  - `splitIntoParts` → bilgi mesajı.
  - `noSpeech` → boş durum.
  - `Ready` iken tekrar denemek düzenlemeleri siler; önce `p-confirmdialog`: `Bu işlem dökümü baştan oluşturur ve yaptığın düzenlemeler silinir. Devam edilsin mi?`
- **Oynatıcı (`audio-bar`):** Yapışkan üst bar, `<audio>` (`src=audioUrl`), oynat/duraklat, ileri-geri 5 sn, ilerleme çubuğu, hız (1×, 1.25×, 1.5×, 2×). `timeupdate` → `state.setCurrentTime`.
- **Bloklar:**
  - `[hh:mm:ss]` zaman butonu → `audio.currentTime = startMs/1000` ve oynat.
  - Konuşmacı adı renkli. Aktif blok (`startMs ≤ t < endMs`) vurgulanır ve görünür değilse yumuşakça kaydırılır (kullanıcı son 3 sn'de elle kaydırdıysa otomatik kaydırma yapılmaz).
- **Dışa aktar:** `p-splitbutton`/menü: TXT, SRT, Word → `exportUrl` ile indirme.

- [ ] **Step 1: Failing testler**

```ts
it('activeBlockId follows current time', () => {
  state.load(detailWith([{ id: 'b1', startMs: 0, endMs: 2000 }, { id: 'b2', startMs: 2500, endMs: 4000 }]));
  state.setCurrentTime(3000); expect(state.activeBlockId()).toBe('b2');
  state.setCurrentTime(2200); expect(state.activeBlockId()).toBeNull();
});
it('same speaker name gets same color', () => {
  const names = ['Ünal Bey', 'Eli'];
  expect(speakerColor('Ünal Bey', names)).toBe(speakerColor('Ünal Bey', names));
  expect(speakerColor('Ünal Bey', names)).not.toBe(speakerColor('Eli', names));
});
it('diarizationFailed shows both retry buttons', () => { /* render StatusPanel with failed+diarizationFailed → both button texts present */ });
it('conversion failure shows no retry button', () => { });
it('retry on a ready transcript asks for confirmation first', () => { /* ConfirmationService.confirm called; API not called until accept */ });
```

- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: Implement et.**
- [ ] **Step 4: PASS + build.**
- [ ] **Step 5: Görsel kontrol.** Playwright MCP ile sahte istemcili akışı izle: yükle → durum adımları → Hazır → blok tıkla → ses atlıyor → aktif blok vurgusu → TXT indir. Ekran görüntülerini kullanıcıya göster.
- [ ] **Step 6: Commit** `feat(frontend): transcript view with synced audio, status and export`

---

### Task 13: Döküm ekranı — düzenleme ve otomatik kayıt

**Files:**
- Create: `frontend/src/app/features/transcript/speaker-panel.ts` (+ spec)
- Modify: `transcript-state.ts`, `block-item.ts`, `transcript.page.ts`

**Interfaces:**
- Consumes: `TranscriptState` (Task 12), `TranscriptsApi.updateDocument` (Task 10)
- Produces: `TranscriptState` içine:
  - `renameSpeaker(key: string, name: string): void`
  - `setBlockText(blockId: string, text: string): void`
  - `setBlockSpeaker(blockId: string, key: string): void`
  - `saveState: Signal<'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'conflict'>`

Davranış:
- **Blok metni:** Tıklayınca yerinde düzenlenen bir textarea (otomatik yükseklik). Esc iptal eder, odak kaybında uygulanır.
- **Blok konuşmacısı:** Blok başında küçük bir seçici; mevcut konuşmacı anahtarları görünen adlarıyla listelenir.
- **Konuşmacı paneli:** Yan panel (mobilde drawer). Her anahtar için renk noktası, düzenlenebilir ad ve o konuşmacının blok sayısı. Boş ad kabul edilmez, eski ada döner.
- **Otomatik kayıt:**
  - Herhangi bir değişiklikten 800 ms sonra tüm `speakers` + değişen blokları (`id, speakerKey, text`) `PUT` eder.
  - Kayıt sürerken gelen değişiklikler bir sonraki kayda birikir.
  - Göstergede `Kaydediliyor…` / `Kaydedildi` / `Kaydedilemedi, tekrar denenecek` (hata → 5 sn sonra tekrar).
  - 409 → `conflict`: düzenleme kapanır, mesaj `Döküm yeniden oluşturuluyor; düzenlemeler kaydedilmedi.` ve durum yenilenir.
- Sayfadan ayrılırken bekleyen kayıt varsa `beforeunload` uyarısı.

- [ ] **Step 1: Failing testler**

```ts
it('debounces edits into a single PUT after 800ms', () => {
  state.setBlockText('b1', 'Bir'); state.setBlockText('b1', 'Bir iki'); state.renameSpeaker('S1', 'Ünal Bey');
  vi.advanceTimersByTime(799); http.expectNone(`/api/transcripts/${id}/document`);
  vi.advanceTimersByTime(1);
  const req = http.expectOne(`/api/transcripts/${id}/document`);
  expect(req.request.body).toEqual({ speakers: { S1: 'Ünal Bey', S2: 'Konuşmacı 2' }, blocks: [{ id: 'b1', speakerKey: 'S1', text: 'Bir iki' }] });
});
it('rename is reflected in every block of that speaker immediately', () => { });
it('409 sets conflict state and disables editing', () => { });
it('empty speaker name is rejected and previous name kept', () => { });
```

- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: Implement et.**
- [ ] **Step 4: PASS + build.**
- [ ] **Step 5: Görsel kontrol.** Playwright MCP ile kontrol et:
  - "Konuşmacı 1" → "Ünal Bey" yapınca tüm bloklar değişiyor.
  - Bir bloğun konuşmacısını değiştirme çalışıyor.
  - Metin düzeltme çalışıyor.
  - Sayfa yenilendikten sonra değişiklikler duruyor.
  - DOCX indiriliyor.
- [ ] **Step 6: Commit** `feat(frontend): inline editing, speaker rename and autosave`

---

### Task 14: Başlatma betiği, README ve son uçtan uca kontrol

**Files:**
- Create: `start.ps1`
- Modify: `README.md`

**Interfaces:**
- Consumes: her şey.

- [ ] **Step 1: `start.ps1` yaz**
  - Ön kontroller: ffmpeg yoksa `winget install Gyan.FFmpeg` önerir; `frontend/node_modules` yoksa `npm ci`; `license.local.ts` yoksa uyarır.
  - Backend'i (`dotnet run --project backend/src/SmartTranscribe.Api`) ve frontend'i (`npm start --prefix frontend`) ayrı pencerelerde başlatır.
  - `http://localhost:4310` hazır olunca tarayıcıyı açar.
  - `-Fake` parametresi `Azure__Speech__UseFake=true` ayarlar.
- [ ] **Step 2: README'yi tamamla (Türkçe)**
  - Ne işe yarar, gereksinimler (ffmpeg, .NET 10, Node).
  - Azure kurulumu (Task 4).
  - PrimeNG lisans dosyası: `license.local.example.ts` → `license.local.ts`.
  - `./start.ps1`.
  - Maliyet notu: 0.10 USD/saat, 2026 sonuna kadar.
  - Gizlilik notu: kayıtlar sadece Azure'a gider, `data/` klasöründe durur, git'e girmez.
  - Bilinen sınırlar: preview model, kişi ayrımı uzun kayıtlarda başarısız olabilir → tekrar butonları.
- [ ] **Step 3: Tüm testleri çalıştır.** Run: `dotnet test backend/SmartTranscribe.slnx` ve `npm test --prefix frontend -- --watch=false` ve `npm run build --prefix frontend`. Expected: hepsi yeşil.
- [ ] **Step 4: Gerçek uçtan uca kontrol**

  Task 4 tamamlandıysa `./start.ps1` (sahte değil). `Eli 3.m4a` ile gerçek döküm al. Playwright MCP ile tüm akışı kaydet (gif) ve kullanıcıya göster. Task 4 blocked ise bunu kullanıcıya açıkça söyle ve `-Fake` ile göster.
- [ ] **Step 5: Gizlilik kontrolü.** Run: `git ls-files | Select-String -Pattern '\.(m4a|mp3|wav|flac)$|license\.local\.ts$|^data/'`. Expected: boş çıktı.
- [ ] **Step 6: Commit** `chore: add start script and README`

# Kayıtları Düzenleme (Renk, Etiket, Not) Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kayıtlara kullanıcı tanımlı renk (önem/durum, tek), etiket (kime/neye ait, çok) ve not verilebilmesi; listede sol çizgi, filtre, arama, sıralama, çoklu seçim ve toplu işlem; detay sayfasında düzenleme; renk/etiket yönetim penceresi.

**Architecture:** Backend'de yeni bir `OrganizerStore`, katalogu `{root}/organizer.json`'da, kayıt başına düzenlemeyi `{root}/transcripts/{id:N}/organize.json`'da tutar (işçinin yeniden yazdığı `meta.json`'a dokunmaz). `TranscriptSummary` bu bilgiyi taşır; katalog CRUD, kayıt başına PUT ve toplu uç noktalar eklenir. Frontend'de katalog bir root servis (`OrganizerCatalogStore`) olarak tutulur; filtre/arama/sıralama saf fonksiyonlardadır ve adres çubuğuyla eşlenir; liste, detay sayfası ve yönetim penceresi bu ikisini kullanır.

**Tech Stack:** .NET 10 Minimal API, xUnit v3 + `Microsoft.AspNetCore.Mvc.Testing`; Angular 22 (signals, OnPush varsayılan), PrimeNG 22, Tailwind 4, Vitest (`ng test`).

**Spec:** `docs/superpowers/specs/2026-10-29-organize-recordings-design.md`

## Global Constraints

- Veritabanı yok. Her yeni dosya yazımı mevcut "geçici dosyaya yaz → yeniden adlandır" + Windows kilit tekrarı kalıbıyla (`TranscriptStore.WriteTextAsync` / `WithFileRetryAsync`) yapılır.
- Renk/etiket/not **asla** `meta.json`'a yazılmaz; `TranscriptionPipeline`, `TranscriptionWorker` ve retry akışı değişmez.
- Sınırlar: renk adı ≤ 24, etiket adı ≤ 32, not ≤ 2000 karakter; en çok 10 renk, 200 etiket. Adlar trim edilir, boş olamaz, Türkçe kurallarla büyük/küçük harf duyarsız benzersizdir.
- Ton anahtarları (sıra sabit): `red, orange, yellow, lime, green, cyan, blue, violet, pink, gray`. Bir ton aynı anda tek renkte. Katalog hex değil ton anahtarı saklar.
- İlk açılışta (`organizer.json` yoksa) hazır renkler, bu sırayla: `Önemli`/`red`, `Yapılacak`/`yellow`, `Yapıldı`/`green`. Etiket yok.
- Artık katalogda olmayan `colorId`/`tagIds` okurken yok sayılır (tembel temizlik); hiçbir ekranda görünmez.
- Renk/etiket/not TXT/SRT/DOCX çıktısına girmez (`TranscriptExporters` değişmez).
- JSON camelCase, enum'lar camelCase string (`AppJson`). Hata yanıtları `Results.Problem(detail: <Türkçe>, statusCode)`.
- Frontend `frontend/CLAUDE.md` kuralları: `input()/output()`, `host` nesnesi, `@if/@for`, `class` bağlamaları; AXE + WCAG AA. PrimeNG 22'de `styleClass` **yok**, `class` kullan.
- URL anahtarları: `renk` (renk kimlikleri, virgülle; `yok` = Renksiz), `etiket` (etiket kimlikleri, virgülle; `yok` = Etiketsiz), `q`, `sira` (`yeni` varsayılan ve URL'ye yazılmaz, `eski`, `renk`, `isim`).
- Arayüz metinleri (birebir): `Renk`, `Etiket`, `Renksiz`, `Etiketsiz`, `Renkleri ve etiketleri yönet`, `Filtreleri temizle`, `Bu filtreyle kayıt yok`, `Rengi kaldır`, `Geri al`, `Seçimi bırak`, `+ Yeni renk`, `+ Yeni etiket`, `Not`, `Düzenle`.
- Commit'ler yalnızca o görevin dosyalarını içerir (çalışma ağacında ilgisiz değişiklikler var: `README.md`, `frontend/angular.json`, `start.ps1`, `SmartTranscibe.ps1`). Commit mesajı sonu: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- Kayıt işlenirken detay sayfası 2 sn'de bir yenilenir; yenileme kullanıcının yazmakta olduğu notu/rengi/etiketleri ezmemeli → Task 9 testi.
- Liste 2 sn'de bir yenilenir; seçim korunmalı, silinen kayıt seçimden düşmeli → Task 8 testi.
- Adres çubuğunda silinmiş bir renk/etiket kimliği (`?renk=eskiId`) boş liste değil, o koşul yokmuş gibi sonuç vermeli → Task 5 testi.
- Katalog üzerinde hızlı ardışık iki değişiklik (iki etiketi arka arkaya oluşturmak) birini kaybetmemeli → Task 1 testi.
- `İSTANBUL` adlı etiket varken `istanbul` oluşturmak reddedilmeli; `unal` araması `Ünal Bey`'i bulmalı → Task 2 ve Task 5 testleri.

---

### Task 1: Backend depolama — `OrganizerStore`

**Files:**
- Create: `backend/src/SmartTranscribe.Api/Organizer/OrganizerModels.cs`
- Create: `backend/src/SmartTranscribe.Api/Organizer/OrganizerStore.cs`
- Create: `backend/src/SmartTranscribe.Api/Storage/JsonFiles.cs`
- Modify: `backend/src/SmartTranscribe.Api/Transcripts/TranscriptStore.cs` (özel `ReadJsonAsync`/`WriteJsonAsync`/`WriteTextAsync`/`WithFileRetryAsync` → `JsonFiles`'a taşınır, davranış aynı)
- Modify: `backend/src/SmartTranscribe.Api/Program.cs` (singleton kaydı)
- Test: `backend/tests/SmartTranscribe.Api.Tests/OrganizerStoreTests.cs`

**Interfaces:**
- Produces:
  - `public sealed record OrganizerColor(string Id, string Name, string Tone);`
  - `public sealed record OrganizerTag(string Id, string Name);`
  - `public sealed record OrganizerCatalog(IReadOnlyList<OrganizerColor> Colors, IReadOnlyList<OrganizerTag> Tags);`
  - `public sealed record RecordingOrganization(string? ColorId, IReadOnlyList<string> TagIds, string Note) { public static RecordingOrganization Empty { get; } }`
  - `public static class ColorTones { public static IReadOnlyList<string> All { get; } }` (Global Constraints sırası)
  - `internal static class JsonFiles { Task<T?> ReadAsync<T>(string path, CancellationToken ct) where T : class; Task WriteAsync<T>(string path, T value, CancellationToken ct); }`
  - `public sealed class OrganizerStore(string root, TranscriptStore transcripts)`:
    - `Task<OrganizerCatalog> GetCatalogAsync(CancellationToken ct)` — dosya yoksa hazır üç rengi yazıp döner.
    - `Task<T> UpdateCatalogAsync<T>(Func<OrganizerCatalog, (OrganizerCatalog Next, T Result)> change, CancellationToken ct)` — tek `SemaphoreSlim` altında oku-değiştir-yaz; `change` exception atarsa hiçbir şey yazılmaz.
    - `Task<RecordingOrganization> GetAsync(Guid id, CancellationToken ct)` — dosya yoksa `Empty`.
    - `Task<RecordingOrganization> UpdateAsync(Guid id, Func<RecordingOrganization, RecordingOrganization> change, CancellationToken ct)` — kayıt başına kilit; dosya `transcripts.FolderOf(id)/organize.json`.
    - `static RecordingOrganization Visible(RecordingOrganization org, OrganizerCatalog catalog)` — katalogda olmayan `ColorId`'yi `null`'a çeker, olmayan `TagIds`'i atar, `TagIds` sırasını korur.

- [ ] **Step 1: Failing tests yaz** (`OrganizerStoreTests`, `TranscriptStoreTests` ile aynı kurulum: geçici kök, `TranscriptStore` + `OrganizerStore`):
  - `Catalog_is_seeded_once_with_three_colors` → `Colors.Select(c => (c.Name, c.Tone))` == `[("Önemli","red"),("Yapılacak","yellow"),("Yapıldı","green")]`, `Tags` boş; tüm renkler silinip yazılınca ikinci `GetCatalogAsync` yine boş renk döner.
  - `Concurrent_catalog_updates_are_not_lost` → 20 paralel `UpdateCatalogAsync` her biri bir etiket ekler → `Tags.Count == 20`.
  - `Organization_defaults_to_empty_and_round_trips` → yeni kayıt için `GetAsync` == `Empty` (`ColorId null`, `TagIds` boş, `Note ""`); `UpdateAsync` sonrası `GetAsync` aynı değeri döner.
  - `Organization_survives_stale_meta_save` → `CreateAsync` ile kayıt, `GetMetaAsync` ile kopya al, `UpdateAsync(colorId:"c1", note:"x")`, sonra eski kopyayı `SaveMetaAsync(old with { Status = Ready })` → `GetAsync` hâlâ `"c1"`/`"x"`.
  - `Visible_drops_unknown_ids` → katalog `{c1}`, `{t1,t2}`; org `("gone", ["t2","gone","t1"], "")` → `(null, ["t2","t1"], "")`.
- [ ] **Step 2: Çalıştır, kırmızı gör** — `dotnet test backend/SmartTranscribe.slnx --filter FullyQualifiedName~OrganizerStoreTests` → derleme hatası/FAIL.
- [ ] **Step 3: `JsonFiles`'ı çıkar, `TranscriptStore`'u ona bağla, `OrganizerModels` + `OrganizerStore`'u yaz; `Program.cs`'e `AddSingleton(sp => new OrganizerStore(<TranscriptStore ile aynı kök>, sp.GetRequiredService<TranscriptStore>()))`.** Kimlik: `Guid.NewGuid().ToString("N")`.
- [ ] **Step 4: Tüm backend testleri yeşil** — `dotnet test backend/SmartTranscribe.slnx` → PASS (mevcut `TranscriptStoreTests` dahil).
- [ ] **Step 5: Commit** — `feat(backend): organizer store for colors, tags and per-recording notes`

### Task 2: Backend — katalog uç noktaları

**Files:**
- Create: `backend/src/SmartTranscribe.Api/Organizer/OrganizerEndpoints.cs`
- Modify: `backend/src/SmartTranscribe.Api/Program.cs` (`app.MapOrganizerEndpoints()`)
- Test: `backend/tests/SmartTranscribe.Api.Tests/OrganizerEndpointsTests.cs`

**Interfaces:**
- Consumes: Task 1 `OrganizerStore.GetCatalogAsync/UpdateCatalogAsync`, `ColorTones.All`.
- Produces (hepsi `/api/organizer` altında):
  - `GET /` → 200 `OrganizerCatalog`
  - `POST /colors` `{ name, tone }` → 201 `OrganizerColor` (sona eklenir)
  - `PUT /colors/{id}` `{ name, tone }` → 200 `OrganizerColor`
  - `PUT /colors/order` `{ ids: string[] }` → 200 `OrganizerCatalog`; `ids` mevcut renklerin tam permütasyonu değilse 400
  - `DELETE /colors/{id}` → 204
  - `POST /tags` `{ name }` → 201 `OrganizerTag`; `PUT /tags/{id}` `{ name }` → 200; `DELETE /tags/{id}` → 204
  - Bilinmeyen kimlik → 404 `"Bulunamadı."`

- [ ] **Step 1: Failing tests** (`IClassFixture<ApiFactory>`; her test kendi benzersiz adlarını kullanır):
  - `Get_returns_seeded_catalog` → 3 renk.
  - `Create_color_validates` → boş ad 400; 25 karakter 400; `tone:"teal"` 400; zaten kullanılan `red` 400; `ÖNEMLİ` (mevcut `Önemli` ile) 400; 10 renk varken 11. → 400; geçerli `{ "Bekliyor", "blue" }` → 201 ve adı trim'li.
  - `Create_tag_rejects_turkish_case_duplicate` → `İSTANBUL` 201, `istanbul` 400, `  Ünal Bey  ` 201 ve ad `Ünal Bey`, 33 karakter 400.
  - `Rename_and_reorder` → `PUT /colors/{id}` ad/ton değişir (kendi tonunu korumak hata değil); `PUT /colors/order` ters sırayla → `GET` aynı sırayı döner; eksik kimlikli sıra → 400.
  - `Delete_removes_from_catalog` → `DELETE` 204 ve `GET`'te yok; bilinmeyen kimlik 404. (Kayıtlardaki etkisi Task 3'te test edilir.)
- [ ] **Step 2: Kırmızı** — `dotnet test backend/SmartTranscribe.slnx --filter FullyQualifiedName~OrganizerEndpointsTests`.
- [ ] **Step 3: Uç noktaları yaz.** Doğrulama `UpdateCatalogAsync` içinde (yarış olmasın); doğrulama hatası için özel bir `OrganizerValidationException(string message)` atılır ve uç nokta 400 Problem'e çevirir. Benzersizlik: `CultureInfo.GetCultureInfo("tr-TR").CompareInfo.Compare(a, b, CompareOptions.IgnoreCase) == 0`. Hata metinleri: `"Ad boş olamaz."`, `"Ad en fazla {n} karakter olabilir."`, `"Bu adda bir renk zaten var."`, `"Bu adda bir etiket zaten var."`, `"Bu ton başka bir renkte kullanılıyor."`, `"Bilinmeyen ton."`, `"En fazla 10 renk olabilir."`, `"En fazla 200 etiket olabilir."`, `"Sıralama tüm renkleri bir kez içermeli."`.
- [ ] **Step 4: Yeşil** — `dotnet test backend/SmartTranscribe.slnx` → PASS.
- [ ] **Step 5: Commit** — `feat(backend): organizer catalog endpoints`

### Task 3: Backend — kayıt başına düzenleme ve özetlerde gösterim

**Files:**
- Modify: `backend/src/SmartTranscribe.Api/Transcripts/TranscriptEndpoints.cs` (`TranscriptSummary`, `TranscriptDetail`, `GET /`, `GET /{id}`, yeni `PUT /{id}/organization`)
- Test: `backend/tests/SmartTranscribe.Api.Tests/OrganizationEndpointsTests.cs`

**Interfaces:**
- Consumes: Task 1 `OrganizerStore.GetAsync/UpdateAsync/Visible`, `GetCatalogAsync`.
- Produces:
  - `TranscriptSummary` yeni alanlar: `string? ColorId`, `IReadOnlyList<string> TagIds`, `string Note`. `From(TranscriptMeta m, RecordingOrganization visible)` imzası (çağıranlar `Visible(...)` sonucunu verir). `GET /api/transcripts` her kayıt için `organize.json`'ı okur; katalog istek başına bir kez okunur.
  - `public sealed record OrganizationUpdate(string? ColorId, List<string>? TagIds, string? Note);`
  - `PUT /api/transcripts/{id}/organization` → 204. Kayıt yok 404; bilinmeyen `colorId`/`tagId` 400 `"Bilinmeyen renk."`/`"Bilinmeyen etiket."`; not > 2000 → 400 `"Not en fazla 2000 karakter olabilir."`. Kayıt durumu ne olursa olsun (işleniyor/başarısız) kabul edilir. `TagIds` tekrarsızlaştırılır, sırası korunur; `Note` `null` ise `""`.

- [ ] **Step 1: Failing tests** (`TranscriptEndpointsTests`'teki `SeedMeta` kalıbıyla):
  - `Put_organization_shows_in_list_and_detail` → PUT `{colorId: <Önemli>, tagIds:[t1,t1], note:"Teklif"}` → `GET /` ve `GET /{id}`'de `colorId`, `tagIds == [t1]`, `note`.
  - `Organization_accepted_while_processing_and_kept_after_worker_save_and_retry` → `SeedMeta(Transcribing)`; PUT; `Store.SaveMetaAsync(meta with { Status = Failed, FailureKind = Transient })` (eski kopya); `POST /retry` → sonra `GET` hâlâ aynı renk/not.
  - `Deleted_color_and_tag_disappear_from_recordings` → PUT ile renk+etiket ver, `DELETE /api/organizer/colors/{id}` ve `/tags/{id}` → `GET /{id}` `colorId == null`, `tagIds` boş.
  - `Put_organization_validates` → bilinmeyen renk 400, bilinmeyen etiket 400, 2001 karakter not 400, bilinmeyen kayıt 404.
  - `Recordings_without_organize_file_are_empty` → `colorId null`, `tagIds []`, `note ""`.
- [ ] **Step 2: Kırmızı** — `dotnet test backend/SmartTranscribe.slnx --filter FullyQualifiedName~OrganizationEndpointsTests`.
- [ ] **Step 3: Uygula.** `TranscriptDetail` kurulumunu yeni alanları da kopyalayacak şekilde güncelle.
- [ ] **Step 4: Yeşil** — `dotnet test backend/SmartTranscribe.slnx` → PASS (mevcut `TranscriptEndpointsTests` dahil).
- [ ] **Step 5: Commit** — `feat(backend): per-recording color, tags and note`

### Task 4: Backend — toplu düzenleme ve toplu silme

**Files:**
- Modify: `backend/src/SmartTranscribe.Api/Transcripts/TranscriptEndpoints.cs`
- Test: `backend/tests/SmartTranscribe.Api.Tests/BulkEndpointsTests.cs`

**Interfaces:**
- Consumes: Task 1, Task 3 doğrulama yardımcıları.
- Produces:
  - `public sealed record BulkOrganizeRequest(List<Guid> Ids, bool SetColor, string? ColorId, List<string>? AddTagIds, List<string>? RemoveTagIds);`
  - `public sealed record BulkOrganizeResult(IReadOnlyList<Guid> Updated, IReadOnlyList<Guid> NotFound, IReadOnlyList<Guid> Failed);` — `Failed`: dosyası o an kilitli/okunamayan kayıtlar (`IOException`/`UnauthorizedAccessException`); işlem diğerleriyle sürer.
  - `POST /api/transcripts/organization/bulk` → 200 `BulkOrganizeResult`. `SetColor=false` ise renk değişmez; `true` ise `ColorId` (null = rengi kaldır) yazılır. Önce ekleme, sonra çıkarma. Bilinmeyen renk/etiket kimliği → 400 ve hiçbir kayıt değişmez. Var olan etiketi tekrar eklemek ve olmayanı çıkarmak hata değil (idempotent). Boş `Ids` → 400 `"Kayıt seçilmedi."`.
  - `public sealed record BulkDeleteRequest(List<Guid> Ids);` `public sealed record BulkDeleteResult(IReadOnlyList<Guid> Deleted, IReadOnlyList<Guid> Skipped, IReadOnlyList<Guid> NotFound, IReadOnlyList<Guid> Failed);` — `Failed`: klasörü o an kilitli olduğu için silinemeyenler; işlem diğerleriyle sürer.
  - `POST /api/transcripts/bulk-delete` → 200 `BulkDeleteResult`; işlemdeki kayıtlar (`IsProcessing`) `Skipped`'e girer ve silinmez.

- [ ] **Step 1: Failing tests:**
  - `Bulk_sets_color_and_adds_removes_tags` → 3 kayıt; `{SetColor:true, ColorId:<Yapıldı>, AddTagIds:[t1], RemoveTagIds:[t2]}` → üçünde renk Yapıldı, t1 var, t2 yok, mevcut not ve diğer etiketler korunur; aynı istek tekrar → aynı sonuç.
  - `Bulk_without_SetColor_keeps_colors` ve `Bulk_SetColor_null_clears`.
  - `Bulk_reports_not_found_and_rejects_unknown_tag_atomically` → bir kimlik bilinmiyor → `NotFound`'da; bilinmeyen etiket → 400 ve hiçbir kayıt değişmemiş.
  - `Bulk_delete_skips_processing` → biri `Transcribing`, biri `Ready`, biri bilinmeyen → `Deleted=[ready]`, `Skipped=[transcribing]`, `NotFound=[unknown]`; işlemdeki kaydın klasörü duruyor.
- [ ] **Step 2: Kırmızı** — `dotnet test backend/SmartTranscribe.slnx --filter FullyQualifiedName~BulkEndpointsTests`.
- [ ] **Step 3: Uygula.** Katalog doğrulaması kayıtlara dokunmadan önce yapılır.
- [ ] **Step 4: Yeşil** — `dotnet test backend/SmartTranscribe.slnx` → PASS.
- [ ] **Step 5: Commit** — `feat(backend): bulk organize and bulk delete`

### Task 5: Frontend — modeller, API, katalog servisi, liste sorgusu (saf mantık)

**Files:**
- Modify: `frontend/src/app/core/api/models.ts`, `frontend/src/app/core/api/transcripts-api.ts`, `frontend/src/app/testing/fixtures.ts` (`summary()` → `colorId: null, tagIds: [], note: ''`)
- Create: `frontend/src/app/core/api/organizer-api.ts`
- Create: `frontend/src/app/core/organizer/tones.ts`
- Create: `frontend/src/app/core/organizer/catalog-store.ts`
- Create: `frontend/src/app/core/format/tr-fold.ts`
- Create: `frontend/src/app/features/home/list-query.ts`
- Test: `frontend/src/app/core/format/tr-fold.spec.ts`, `frontend/src/app/features/home/list-query.spec.ts`, `frontend/src/app/core/organizer/catalog-store.spec.ts`

**Interfaces:**
- Consumes: Task 2–4 uç noktaları.
- Produces:
  - `models.ts`: `type ColorTone = 'red'|'orange'|'yellow'|'lime'|'green'|'cyan'|'blue'|'violet'|'pink'|'gray'`; `OrganizerColor {id; name; tone: ColorTone}`; `OrganizerTag {id; name}`; `OrganizerCatalog {colors; tags}`; `TranscriptSummary` + `colorId: string|null; tagIds: string[]; note: string`; `OrganizationUpdate {colorId: string|null; tagIds: string[]; note: string}`; `BulkOrganizeRequest {ids: string[]; setColor: boolean; colorId: string|null; addTagIds: string[]; removeTagIds: string[]}`; `BulkOrganizeResult {updated: string[]; notFound: string[]; failed: string[]}`; `BulkDeleteResult {deleted; skipped; notFound; failed}` (hepsi `string[]`).
  - `TranscriptsApi`: `updateOrganization(id, body: OrganizationUpdate): Observable<void>`, `bulkOrganize(body): Observable<BulkOrganizeResult>`, `bulkDelete(ids: string[]): Observable<BulkDeleteResult>`.
  - `OrganizerApi` (`@Service()`): `catalog()`, `createColor(name, tone)`, `updateColor(id, name, tone)`, `reorderColors(ids)`, `deleteColor(id)`, `createTag(name)`, `renameTag(id, name)`, `deleteTag(id)`.
  - `tones.ts`: `TONES: Record<ColorTone, { label: string; hex: string }>` — etiketler: Kırmızı, Turuncu, Sarı, Limon, Yeşil, Camgöbeği, Mavi, Mor, Pembe, Gri; hex'ler `surface-900` (koyu) zemin üzerinde metin olarak ≥ 4.5:1 olacak şekilde seçilir (Tailwind 400 tonları başlangıç: `#f87171 #fb923c #facc15 #a3e635 #34d399 #22d3ee #60a5fa #a78bfa #f472b6 #a1a1aa`).
  - `OrganizerCatalogStore` (`@Service()`): `catalog: Signal<OrganizerCatalog>` (yüklenene kadar boş), `colorById(id): OrganizerColor|undefined`, `tagById(id)`, `load(): Promise<void>` (bir kez; tekrar çağrı aynı promise), `reload()`, ve OrganizerApi'nin her mutasyonu için aynı adlı `async` sarmalayıcı (başarıda `reload()`; hata metnini `HttpErrorResponse.error.detail`'den fırlatır).
  - `trFold(s: string): string` — `toLocaleLowerCase('tr')`, NFD + birleşik işaretleri sil, `ı`→`i`.
  - `list-query.ts`:
    - `type SortKey = 'yeni'|'eski'|'renk'|'isim'`
    - `interface ListQuery { colors: string[]; noColor: boolean; tags: string[]; untagged: boolean; q: string; sort: SortKey }`, `EMPTY_QUERY`
    - `parseQuery(params: ParamMap): ListQuery`, `toQueryParams(q: ListQuery): Params` (boş alanlar `null` → URL'den silinir)
    - `applyQuery(items: TranscriptSummary[], q: ListQuery, catalog: OrganizerCatalog): TranscriptSummary[]`
    - `isFiltered(q: ListQuery): boolean`

- [ ] **Step 1: Failing tests:**
  - `trFold`: `trFold('ÜNAL') === trFold('unal')`, `trFold('İstanbul') === 'istanbul'`, `trFold('IŞIK') === 'isik'`.
  - `applyQuery` (5 kayıt, spec §7 tablosu: 1 Önemli+ÜnalBey, 2 Yapılacak+AdilBey, 3 Yapıldı+ÜnalBey, 4 Önemli+ÜnalBey+Sözleşme, 5 renksiz+ÜnalBey):
    - `colors=[Önemli]` → [1,4]; `tags=[ÜnalBey]` → [1,3,4,5]; `colors=[Önemli], tags=[ÜnalBey]` → [1,4]; `colors=[Yapılacak], tags=[ÜnalBey]` → []; `tags=[ÜnalBey, Sözleşme]` → [4] (etiketler "ve"); `colors=[Önemli], noColor=true` → [1,4,5]; `untagged=true` (6. etiketsiz kayıt eklenerek) → yalnız o.
    - Silinmiş kimlik: `colors=['gone']` → koşul yok sayılır, 5 kaydın hepsi; `colors=['gone', Önemli]` → [1,4].
    - Arama: `q='unal'` kayıt adı `Ünal Bey 01`'i bulur; `q='teklif'` notunda `Teklifi gönder` olanı bulur.
    - Sıralama: `yeni` createdAt azalan; `eski` artan; `renk` katalog sırası (Önemli, Yapılacak, Yapıldı), renksiz en sonda, eşitlikte yeniden eskiye; `isim` `localeCompare(…, 'tr')`.
  - `parseQuery/toQueryParams`: `?renk=a,yok&etiket=yok&q=x&sira=renk` ↔ `{colors:['a'], noColor:true, tags:[], untagged:true, q:'x', sort:'renk'}`; `untagged` ile `tags` birlikte gelirse `untagged` kazanır ve `tags` boşalır; `sort:'yeni'` URL'ye yazılmaz.
  - `OrganizerCatalogStore`: `load()` iki kez çağrılınca tek `GET /api/organizer`; `createTag` → `POST /api/organizer/tags` sonra `GET` ile yeniden yükler; 400 yanıtında `detail` metniyle reject eder.
- [ ] **Step 2: Kırmızı** — `cd frontend && npx ng test --watch=false --include src/app/features/home/list-query.spec.ts --include src/app/core/format/tr-fold.spec.ts --include src/app/core/organizer/catalog-store.spec.ts`.
- [ ] **Step 3: Uygula.**
- [ ] **Step 4: Yeşil** — `cd frontend && npx ng test --watch=false` → tüm testler PASS.
- [ ] **Step 5: Commit** — `feat(frontend): organizer models, catalog store and list query`

### Task 6: Frontend — liste satırı, filtre çubuğu, arama, sıralama

**Files:**
- Create: `frontend/src/app/features/home/filter-bar.ts`
- Create: `frontend/src/app/features/home/history-row.ts` (satır, `history-list.ts`'ten ayrılır)
- Modify: `frontend/src/app/features/home/history-list.ts`
- Test: `frontend/src/app/features/home/filter-bar.spec.ts`, `frontend/src/app/features/home/history-list.spec.ts`

**Interfaces:**
- Consumes: Task 5 `ListQuery`, `parseQuery/toQueryParams/applyQuery/isFiltered`, `OrganizerCatalogStore`, `TONES`.
- Produces:
  - `FilterBar`: `query = model.required<ListQuery>()`, `items = input.required<TranscriptSummary[]>()` (sayılar tüm kayıtlardan), `manage = output<void>()`. RENK satırı: katalog sırasıyla renkler + `Renksiz`; ETİKET satırı: etiketler (ada göre) + `Etiketsiz`. Rozet: `aria-pressed`, ad + `· sayı`, sayı 0 ise soluk. Arama kutusu (`aria-label="Kayıtlarda ara"`, 250 ms gecikme), sıralama seçimi (`Yeniden eskiye`, `Eskiden yeniye`, `Renge göre`, `İsme göre`), sağda `Renkleri ve etiketleri yönet`.
  - `HistoryRow`: `item = input.required<TranscriptSummary>()`; gösterim: 4 px sol çizgi (`TONES[tone].hex`), meta satırının sonunda `· ● <renk adı>` (rengin tonunda), gri etiket rozetleri (`#` önekli, ada göre değil `tagIds` sırasıyla), not varsa not düğmesi (`aria-label="Not"`) → PrimeNG Popover'da notun tamamı (`white-space: pre-line`) + `Düzenle` bağlantısı (`/t/:id`). Bu görevde çizgi henüz tıklanmaz (Task 7).
  - `HistoryList`: `query` sinyali `ActivatedRoute.queryParamMap`'ten okunur, değişince `router.navigate([], { queryParams: toQueryParams(q), replaceUrl: true })`. Filtre aktifse `"{toplam} kayıttan {gösterilen}'i gösteriliyor"` + `Filtreleri temizle`; sonuç boşsa `Bu filtreyle kayıt yok` + temizle düğmesi. `OrganizerCatalogStore.load()` bileşen açılışında.

- [ ] **Step 1: Failing tests:**
  - `filter-bar.spec`: Önemli rozetine tıklama `query.colors`'a ekler ve `aria-pressed="true"` olur; `Etiketsiz` seçiliyken bir etikete tıklamak `untagged`'i kapatır; sayılar `items`'tan hesaplanır (filtreden bağımsız).
  - `history-list.spec`: `?renk=<Önemli>` ile açılınca yalnız önemli kayıtlar ve `"2 kayıttan 1'i gösteriliyor"`; `Filtreleri temizle` sonrası URL'de `renk` yok; renkli kaydın satır metninde `Önemli` geçer ve çizgi elemanı rengin hex'ini taşır; notlu kayıtta `Not` düğmesi, notsuzda yok; filtre sonucu boşken `Bu filtreyle kayıt yok`. Mevcut 2 sn yoklama testleri yeşil kalır (her testte `GET /api/organizer` da flush edilir).
- [ ] **Step 2: Kırmızı** — `cd frontend && npx ng test --watch=false --include src/app/features/home/filter-bar.spec.ts --include src/app/features/home/history-list.spec.ts`.
- [ ] **Step 3: Uygula.**
- [ ] **Step 4: Yeşil** — `cd frontend && npx ng test --watch=false` → PASS.
- [ ] **Step 5: Commit** — `feat(frontend): color bar, tags, note popover and filters in the list`

### Task 7: Frontend — çizgiden tek tıkla renk ve "Geri al"

**Files:**
- Create: `frontend/src/app/core/organizer/undo.ts`
- Create: `frontend/src/app/core/organizer/undo-toast.ts`
- Create: `frontend/src/app/features/home/color-menu.ts`
- Modify: `frontend/src/app/features/home/history-row.ts`, `frontend/src/app/features/home/history-list.ts`, `frontend/src/app/features/home/home.page.ts`
- Test: `frontend/src/app/core/organizer/undo.spec.ts`, `frontend/src/app/features/home/history-list.spec.ts`

**Interfaces:**
- Consumes: Task 5 `TranscriptsApi.updateOrganization/bulkOrganize`, `OrganizerCatalogStore`.
- Produces:
  - `UndoService` (`@Service()`): `current: Signal<{ message: string } | null>`, `offer(message: string, undo: () => Promise<void>): void` (öncekini düşürür, 8000 ms sonra kapanır), `undo(): Promise<void>`, `dismiss()`.
  - `UndoToast` bileşeni: `current` varsa ekranın altında mesaj + `Geri al` düğmesi; kapsayıcı `aria-live="polite"`. `HomePage` ve `TranscriptPage`'e eklenir.
  - `ColorMenu`: `current = input<string|null>()`, `pick = output<string|null>()`; renkler katalog sırasıyla + `Rengi kaldır`; klavyeyle gezilir, `Esc` kapatır.
  - `HistoryRow` çizgisi bir düğme olur (`aria-label="Rengi değiştir: <ad|Renk yok>"`, hover/focus'ta tıklama alanı 12 px), satır bağlantısının dışında; `HistoryRow` `colorChange = output<string|null>()`.
  - `HistoryList.setColor(ids: string[], colorId: string|null)`: önceki renkleri saklar, `bulkOrganize({ids, setColor:true, colorId, addTagIds:[], removeTagIds:[]})`, listeyi yeniler, `undo.offer("{n} kayıtta renk ‘{ad}’ oldu" | "{n} kayıtta renk kaldırıldı", …)`. Geri al: önceki renk değerine göre gruplayıp grup başına bir `bulkOrganize`.

- [ ] **Step 1: Failing tests:**
  - `undo.spec`: `offer` sonrası `current` dolu; 8000 ms sonra `null`; yeni `offer` eskisini düşürür; `undo()` verilen fonksiyonu bir kez çağırır ve kapatır.
  - `history-list.spec`: çizgi düğmesine tıkla → menüde `Yapıldı` → `POST /api/transcripts/organization/bulk` gövdesi `{ids:['abc'], setColor:true, colorId:<Yapıldı>, addTagIds:[], removeTagIds:[]}`; ardından `Geri al` → gövde önceki renk kimliğiyle.
- [ ] **Step 2: Kırmızı** — `cd frontend && npx ng test --watch=false --include src/app/core/organizer/undo.spec.ts --include src/app/features/home/history-list.spec.ts`.
- [ ] **Step 3: Uygula.**
- [ ] **Step 4: Yeşil** — `cd frontend && npx ng test --watch=false` → PASS.
- [ ] **Step 5: Commit** — `feat(frontend): quick color change from the list with undo`

### Task 8: Frontend — çoklu seçim ve toplu işlem çubuğu

**Files:**
- Create: `frontend/src/app/features/home/selection.ts`
- Create: `frontend/src/app/features/home/bulk-bar.ts`
- Create: `frontend/src/app/features/home/tag-menu.ts`
- Modify: `frontend/src/app/features/home/history-row.ts`, `frontend/src/app/features/home/history-list.ts`
- Test: `frontend/src/app/features/home/selection.spec.ts`, `frontend/src/app/features/home/tag-menu.spec.ts`, `frontend/src/app/features/home/history-list.spec.ts`

**Interfaces:**
- Consumes: Task 5, Task 7 `ColorMenu`, `HistoryList.setColor`, `UndoService`.
- Produces:
  - `Selection` (saf sınıf, `signal` tabanlı): `ids: Signal<ReadonlySet<string>>`, `toggle(id, opts?: { range: boolean; ordered: string[] })` (Shift+tık: son tıklanandan bu kayda kadar `ordered` içindeki aralık), `setAll(ids: string[], on: boolean)`, `clear()`, `retain(existing: string[])` (listede olmayanları düşürür), `state(visible: string[]): 'none'|'some'|'all'`.
  - `TagMenu`: `items = input.required<TranscriptSummary[]>()` (seçililer), `add = output<string>()`, `remove = output<string>()`, `create = output<string>()`. Her etiket için üç durum: hepsinde → işaretli, bazısında → `indeterminate`, hiçbirinde → boş. İşaretli/yarım olana tıklama: yarım → `add`; işaretli → `remove`; boş → `add`. Arama kutusu (`aria-label="Etiket ara ya da oluştur"`); tam eşleşme yoksa `+ "<ad>" etiketini oluştur ve ekle` satırı.
  - `BulkBar`: ekranın altına yapışık; `"{n} kayıt seçili"` (+ gizli varsa ` ({g}'i gizli)`), `Renk ▾` (ColorMenu), `Etiket ▾` (TagMenu), `Sil`, `Seçimi bırak`.
  - `HistoryRow`: `selected = input<boolean>()`, `selectionVisible = input<boolean>()`, `toggle = output<{ shift: boolean }>()`; onay kutusu `aria-label="<ad> kaydını seç"`, hover/focus'ta ya da `selectionVisible` iken görünür.
  - `HistoryList`: başlıkta üç durumlu "tümünü seç" (yalnız süzülmüş kayıtlar); her liste yenilemesinde `selection.retain(allIds)`; `Esc` seçimi bırakır. Etiket ekle/çıkar → `bulkOrganize` + `undo.offer("{n} kayda ‘{ad}’ etiketi eklendi" | "… çıkarıldı")`, geri al = tersi işlem yalnız önceden durumu farklı olan kimliklere. Oluştur → `catalog.createTag(ad)` sonra ekle. Renk/etiket sonrası seçim korunur. Sil → onay (`"{n} kayıt ve ses dosyaları kalıcı olarak silinecek."`) → `bulkDelete` → seçim temizlenir; `skipped` varsa uyarı `"{k} kayıt işlendiği için silinmedi."`. Toplu renk/etiket yanıtında `notFound` doluysa uyarı `"{k} kayıt bulunamadı; değişiklik uygulanmadı."`. Toplu yanıtlarda `failed` doluysa uyarı `"{k} kayıt şu an kullanımda olduğu için değiştirilemedi; tekrar deneyin."` (silmede `"… silinemedi; tekrar deneyin."`). Sonuçlar `aria-live` ile duyurulur.

- [ ] **Step 1: Failing tests:**
  - `selection.spec`: Shift ile aralık seçimi; `retain` silineni düşürür; `state` none/some/all.
  - `tag-menu.spec`: iki seçiliden birinde `Ünal Bey` → kutu `indeterminate`; tıklama `add('t1')` yayar; `yeni` yazınca `+ "yeni" etiketini oluştur ve ekle` görünür, `Ünal bey` yazınca görünmez (Türkçe duyarsız eşleşme).
  - `history-list.spec`: iki kayıt seç → `2 kayıt seçili`; yoklama yeni listede biri yokken döner → `1 kayıt seçili`; filtre birini gizler → `2 kayıt seçili (1'i gizli)`; `Sil` onayı → `POST /api/transcripts/bulk-delete` ve `skipped` dolu yanıtta uyarı metni; `Esc` seçimi bırakır.
- [ ] **Step 2: Kırmızı** — `cd frontend && npx ng test --watch=false --include src/app/features/home/selection.spec.ts --include src/app/features/home/tag-menu.spec.ts --include src/app/features/home/history-list.spec.ts`.
- [ ] **Step 3: Uygula.**
- [ ] **Step 4: Yeşil** — `cd frontend && npx ng test --watch=false` → PASS.
- [ ] **Step 5: Commit** — `feat(frontend): multi-select with bulk color, tags and delete`

### Task 9: Frontend — detay sayfasında renk, etiket ve not

**Files:**
- Create: `frontend/src/app/features/transcript/organization-draft.ts`
- Create: `frontend/src/app/features/transcript/organize-panel.ts`
- Modify: `frontend/src/app/features/transcript/transcript.page.ts`
- Test: `frontend/src/app/features/transcript/organization-draft.spec.ts`, `frontend/src/app/features/transcript/organize-panel.spec.ts`

**Interfaces:**
- Consumes: Task 5 `TranscriptsApi.updateOrganization`, `OrganizerCatalogStore`; Task 7 `ColorMenu` davranışı (renk seçici aynı listeyi gösterir); Task 8 `TagMenu` (tek kayıt için `items=[detail]`).
- Produces:
  - `OrganizationDraft` (`TranscriptPage` tarafından provide edilir): `value: Signal<OrganizationUpdate>`, `saveState: Signal<'idle'|'pending'|'saving'|'saved'|'error'>`, `init(id: string, from: TranscriptSummary)` — **yalnız ilk çağrıda ya da kimlik değişince** değeri alır, sonraki yoklamalarda yok sayar; `setColor(id|null)`, `addTag(id)`, `removeTag(id)`, `setNote(text)`; renk/etiket hemen, not 800 ms sonra `PUT /organization` (tam gövde); hata → `error` ve 5000 ms sonra tekrar; `hasUnsavedChanges()`, `flushNow(): Promise<void>`; yok edilirken bekleyen değişikliği gönderir.
  - `OrganizePanel`: başlık altında; `Renk` seçici, `Etiketler` (rozetler + TagMenu, `create` → `catalog.createTag` sonra ekle), `Not` (`textarea`, `maxlength=2000`, `aria-label="Not"`, kalan karakter 200'ün altına inince gösterilir), kaydetme göstergesi dökümdeki metinlerle aynı (`Kaydediliyor…`, `Kaydedildi`, `Kaydedilemedi, tekrar denenecek`). Kayıt durumu ne olursa olsun görünür (işleniyor/başarısız dahil).
  - `TranscriptPage`: `warnUnsaved` ve dışa aktarmadan önceki flush hem `state` hem `draft`'ı kapsar; `state.detail()` her değiştiğinde `draft.init(id, detail)`.

- [ ] **Step 1: Failing tests:**
  - `organization-draft.spec`: `init` sonrası `setNote('a')` → 800 ms sonra tek `PUT /api/transcripts/abc/organization` gövdesi `{colorId, tagIds, note:'a'}`; not yazılırken (`pending`) ikinci `init` farklı bir notla gelirse değer değişmez (**yoklama ezmesin**); `setColor` hemen PUT; 500 → `error`, 5000 ms sonra tekrar PUT; `flushNow` bekleyeni hemen gönderir.
  - `organize-panel.spec`: `status:'transcribing'` olan detayda panel görünür ve not alanı yazılabilir; 2001. karakter girilemez (`maxlength`).
- [ ] **Step 2: Kırmızı** — `cd frontend && npx ng test --watch=false --include src/app/features/transcript/organization-draft.spec.ts --include src/app/features/transcript/organize-panel.spec.ts`.
- [ ] **Step 3: Uygula.**
- [ ] **Step 4: Yeşil** — `cd frontend && npx ng test --watch=false` → PASS (mevcut `transcript-*.spec.ts` dahil).
- [ ] **Step 5: Commit** — `feat(frontend): color, tags and note on the transcript page`

### Task 10: Frontend — "Renkleri ve etiketleri yönet" penceresi

**Files:**
- Create: `frontend/src/app/features/organizer/manage-dialog.ts`
- Modify: `frontend/src/app/features/home/history-list.ts` (filtre çubuğundaki bağlantı), `frontend/src/app/features/transcript/organize-panel.ts` (seçicilerin altındaki `Renkleri ve etiketleri yönet` bağlantısı)
- Test: `frontend/src/app/features/organizer/manage-dialog.spec.ts`

**Interfaces:**
- Consumes: Task 5 `OrganizerCatalogStore` mutasyonları, `TONES`; `TranscriptsApi.list()` (kullanım sayıları için, pencere açılınca bir kez).
- Produces:
  - `ManageDialog`: `visible = model<boolean>()`. PrimeNG Dialog, iki bölüm `Renkler` / `Etiketler`.
    - Renkler: katalog sırasıyla; ad alanı (blur/Enter'da kaydeder, boş ya da hata → eski ad geri gelir ve hata metni satırın altında `role="alert"`), 10 tonluk palet (başka renkte kullanılan tonlar `disabled`, `aria-label` = ton etiketi), `Yukarı taşı`/`Aşağı taşı` düğmeleri (`reorderColors`), sil. `+ Yeni renk`: ilk boş tonla `Yeni renk`, `Yeni renk 2` … adıyla oluşturur ve ad alanına odaklanır; 10 renk varken devre dışı.
    - Etiketler: ada göre (`localeCompare(…, 'tr')`), ad alanı, `"{n} kayıtta"`, sil. `+ Yeni etiket`.
    - Silme onayı: `"‘{ad}’ {n} kayıtta kullanılıyor. Kayıtlar silinmez, yalnızca bu renk/etiket kalkar."` (n = 0 ise ilk cümle `"‘{ad}’ hiçbir kayıtta kullanılmıyor."`).
    - Kaydet düğmesi yok; her değişiklik anında. Pencere kapanınca liste yenilenir (`HistoryList` `visible` false olunca `list.reload()`).

- [ ] **Step 1: Failing tests:**
  - Ton paleti: `red` başka renkteyse o ton düğmesi `disabled`.
  - Ad değişikliği 400 (`Bu adda bir renk zaten var.`) → alan eski ada döner ve metin `role="alert"` ile görünür.
  - Silme onayı metni kullanım sayısını içerir (liste yanıtında 2 kayıtta `t1` varken `"2 kayıtta kullanılıyor"`).
  - `Aşağı taşı` → `PUT /api/organizer/colors/order` gövdesi yeni sırayla.
  - 10 renk varken `+ Yeni renk` devre dışı.
- [ ] **Step 2: Kırmızı** — `cd frontend && npx ng test --watch=false --include src/app/features/organizer/manage-dialog.spec.ts`.
- [ ] **Step 3: Uygula.**
- [ ] **Step 4: Yeşil** — `cd frontend && npx ng test --watch=false` → PASS.
- [ ] **Step 5: Commit** — `feat(frontend): manage colors and tags dialog`

### Task 11: Elle yazılmış kontrolleri PrimeNG bileşenlerine çevir

Kullanıcı kuralı (`frontend/CLAUDE.md` → "UI Components: PrimeNG first"): PrimeNG'de karşılığı olan her kontrol PrimeNG bileşeni olmalı. Davranış (klavye, `Esc`, odak dönüşü, üç durumlu seçim, aria metinleri, Türkçe metinler) korunur; testler yeni bileşenlere göre güncellenir, gevşetilmez.

**Files (en az):**
- Modify: `frontend/src/app/features/home/color-menu.ts` → popover içinde `p-listbox` (tek seçim, renk noktası + ad item şablonu) ya da `p-menu`; "Rengi kaldır" seçeneği korunur.
- Modify: `frontend/src/app/features/home/tag-menu.ts` → her satır `p-checkbox` (`[indeterminate]` ile üç durum), arama `pInputText`, oluşturma satırı `p-button` (text).
- Modify: `frontend/src/app/features/home/filter-bar.ts` → sıralama `p-select`; RENK/ETİKET rozetleri `p-togglebutton` (ya da `p-button` + `aria-pressed` yalnız PrimeNG toggle uygun değilse, nedenini yorumla); arama `pInputText`.
- Modify: `frontend/src/app/features/home/history-row.ts`, `history-list.ts` → satır ve "Tümünü seç" kutuları `p-checkbox` (`binary`, başlıkta `indeterminate`); diğer düğmeler `p-button`.
- Modify: `frontend/src/app/features/home/bulk-bar.ts` → düğmeler `p-button`.
- Modify: `frontend/src/app/core/organizer/undo-toast.ts` → `p-toast` (ayrı `key`, özel şablon, "Geri al" düğmesi `p-button`); 8 sn, üzerine gelince/odakta durma ve odak dönüşü davranışı korunur (PrimeNG toast'un kendi davranışı yetmiyorsa üstüne eklenir).
- Modify: `frontend/src/app/features/transcript/block-item.ts` → konuşmacı seçimi `p-select`, metin düzenleme `pTextarea` + `autoResize` (elle yükseklik/kaydırma kodu kaldırılır; düzenlerken kaydırma çubuğu çıkmaz).
- Tüm `frontend/src/app` içinde kalan yerel `<button>`, `<select>`, `<input type="checkbox">`, `<textarea>` ve `role="menu|menuitem|checkbox"` kullanımlarını tara; PrimeNG karşılığı olanları çevir, olmayanlarda tek satır yorumla nedenini yaz.

**Interfaces:** Dışarıya açılan girdi/çıktılar (`ColorMenu.current/pick/toggle`, `TagMenu.items/add/remove/create`, `FilterBar.query/items/manage`, `HistoryRow` olayları, `UndoService`) değişmez.

- [ ] **Step 1:** Her dosya için mevcut spec'leri yeni DOM'a göre güncelle (aynı davranış iddiaları), çalıştır → kırmızı.
- [ ] **Step 2:** Bileşenleri çevir. PrimeNG API'sini `frontend/node_modules/primeng` tip tanımlarından ya da https://primeng.org belgelerinden doğrula.
- [ ] **Step 3:** `cd frontend && npx ng test --watch=false` ve `npx ng build` → PASS; `grep` ile kalan yerel kontrol yok (gerekçeli istisnalar hariç).
- [ ] **Step 4: Commit** — `refactor(frontend): use PrimeNG components for every control`

### Task 13: Detay sayfası düzeni — düzenleme kartı sağa, uyarı animasyonsuz, tekrar deneme seçenekleri açıklamalı

Kullanıcı geri bildirimi (2026-10-29, ekran görüntüsüyle): sayfanın renk/etiket/not bölümüyle başlaması iyi değil; bölüm daha sade olmalı ve sağda küçük bir alana taşınmalı. `p-message` uyarısı animasyonla gelip içeriği aşağı itiyor, anında görünmeli. "30 dakikalık parçalarla tekrar dene" ne yapıyor anlaşılmıyor. Bu görev spec §5.4'teki "başlık altında" yerleşimini değiştirir.

**Files:**
- Modify: `frontend/src/app/features/transcript/organize-panel.ts` → sade, dar bir kart: başlık "Düzenleme" (küçük), Renk ve Etiketler küçük boyutlu (`size="small"`) PrimeNG kontrolleri alt alta; not boşken yalnız `+ Not ekle` (`p-button` text, small) görünür, tıklanınca `pTextarea autoResize` (2 satırdan başlar) açılır ve odaklanır; not doluysa alan açık gelir. Kaydetme durumu küçük metin. `Renkleri ve etiketleri yönet` küçük bağlantı en altta.
- Modify: `frontend/src/app/features/transcript/transcript.page.ts` →
  - Kart, hazır dökümde sağ sütunda (`aside`) "Konuşmacılar" panelinin ÜSTÜNDE durur; başlık altındaki geniş bölüm kaldırılır. Dar ekranda (sütun yoksa) aside zaten metnin altına iner.
  - Döküm hazır değilken (kuyruk/işleniyor/başarısız; aside yok) kart durum panelinin altında, en fazla `max-w-sm` genişlikte durur (her durumda görünür kalır).
  - Uyarı `p-message`'ları animasyonsuz: `[motionOptions]` ile giriş/çıkış animasyonu kapatılır (PrimeNG MCP ile API'yi doğrula); içerik itilmez.
  - "30 dakikalık parçalarla tekrar dene" yalnız kayıt süresi 30 dakikadan uzunsa (`durationSeconds > 1800`) gösterilir. Her tekrar deneme seçeneğinin altında tek satır açıklama (küçük, soluk):
    - 30 dk: `"Kaydı 30 dakikalık parçalara bölüp kişi ayrımıyla yeniden döker. Uzun kayıtlarda kişi ayrımı başarısız olduğunda işe yarar."`
    - Kişi ayrımı olmadan: `"Kişileri ayırmadan yeniden döker; metin tek konuşmacı olarak gelir."`
  - Aynı kural `status-panel.ts`'teki başarısız durum düğmeleri için de geçerli (30 dk seçeneği yalnız uzun kayıtlarda; açıklamalar aynı).
- Test: ilgili spec'ler — kart aside içinde ve Konuşmacılar'dan önce; işleniyorken kart durum panelinin altında; boş notta yalnız `+ Not ekle`, tıklanınca alan açılıp odaklanır; 30 dk düğmesi 1800 sn ve altı kayıtta yok, üstünde var; açıklama metinleri birebir; `p-message` animasyon girişi kapalı.

- [ ] **Step 1:** Spec'leri yaz/güncelle → kırmızı.
- [ ] **Step 2:** Uygula (yalnız PrimeNG bileşenleri; MCP ile doğrula).
- [ ] **Step 3:** `cd frontend && npx ng test --watch=false` ve `npx ng build` → PASS.
- [ ] **Step 4: Commit** — `feat(frontend): compact organize card in the side column; instant warnings; explained retry options`

### Task 14: Kayıt listesi `p-table` olur — ayrı liste sayfası, sütun filtreleri, sayfalama

Kullanıcı geri bildirimi (2026-10-29): renk/etiket filtreleri filtre butonu gibi durmuyor; tablolar `p-table` olmalı (liste elle yazılmış `ul/li` idi); ayrı bir **liste sayfası** istiyor — yalnız kayıtlar ve filtreler; hem o sayfada hem ana sayfadaki "Geçmiş dökümler"de sayfalama; kayda tıklayınca detaya gidip geri dönünce aynı filtreler aktif kalmalı. Bu görev Task 6–8'in liste arayüzünün yerini alır (veri/mantık katmanı korunur).

**Kararlar (kullanıcı detay vermedi, hızlı ilerlemek için denetleyici verdi):**
1. Yeni rota `/kayitlar` → `RecordingsPage` (lazy): yalnız başlık satırı ("Kayıtlar" + `← Ana sayfa`), tablo ve toplu işlem çubuğu. Üst kısımda yükleme paneli/hero yok. Ana sayfa (`/`) aynı tabloyu "Geçmiş dökümler" olarak gösterir (sayfalama 5 satır) ve altında `Tüm kayıtlar` bağlantısı `/kayitlar`'a gider.
2. Tek bileşen `RecordingsTable` (`p-table`): iki sayfada da kullanılır; `compact` girdisiyle ana sayfada az satır/az özellik (filtre huniler ve seçim her iki sayfada da var; sayfa boyutu seçici yalnız liste sayfasında).
3. Sütunlar: seçim (`p-tableHeaderCheckbox` / `p-tableCheckbox`, başlıkta üç durumlu "tümünü seç" — süzülmüş liste), renk çizgisi + ad (**Renk** sütunu, başlıkta **huni filtre düğmesi**), **Ad** (bağlantı → `/t/:id`, sıralanabilir), **Etiketler** (başlıkta huni filtre düğmesi), **Tarih** (sıralanabilir, varsayılan yeniden→eskiye), **Süre**, **Not** (simge + popover), **Durum** (`p-tag`), sil. `p-columnFilter` `display="menu"`: Renk filtresi = çoklu seçim (renkler + `Renksiz`, "veya"), Etiket filtresi = çoklu seçim (etiketler + `Etiketsiz`; seçili etiketler "ve"). Aktif filtre sütun başlığında huni dolu/rozetli görünür ve `Filtreleri temizle` tablo üstünde.
4. Eski `FilterBar` (rozet/sıralama/arama) kalkar. Arama kutusu (`pInputText` + `p-iconfield`) tablo üstünde kalır; sıralama sütun başlıklarından yapılır (`pSortableColumn`). Aynı filtre mantığı (`applyQuery`, `list-query.ts`) kullanılır: PrimeNG `p-table`'ı `[lazy]="true"` ile ya da özel `FilterService` eşleştirmesiyle kullanma kararı uygulayıcıya aittir — şart: filtre semantiği (renk veya / etiket ve / gruplar ve / Renksiz-Etiketsiz) ve Türkçe arama davranışı birebir korunur, mevcut `list-query` testleri yeşil kalır.
5. **URL tek doğruluk kaynağı** (mevcut `renk`, `etiket`, `q`, `sira` anahtarları + yeni `sayfa` ve `satir`): filtre, arama, sıralama, sayfa ve sayfa boyutu adres çubuğunda; `replaceUrl: true`.
6. **Detaydan geri dönünce aynı filtreler:** son ziyaret edilen liste adresi (yol + sorgu) küçük bir `ListReturn` servisinde tutulur (`@Service()`); detay sayfasındaki `← Dökümler` bağlantısı ve logo o adrese gider (liste hiç açılmadıysa `/`). Tarayıcı geri tuşu da çalışır (adres zaten sorguyu taşıyor). Test: filtreli liste → kayda tıkla → geri bağlantısı aynı sorguyu taşır.
7. Toplu işlem çubuğu, renk/etiket menüleri, "Geri al", yönetim penceresi ve seçim davranışları (Shift aralık, `Esc`, süzülmüş "tümünü seç", gizli seçili sayısı "(N tanesi gizli)") aynı kalır — `p-table`'ın yerleşik seçimi kullanılırsa Shift aralık ve 2 sn'lik yenilemede seçimin korunması (id ile) yeniden doğrulanır.
8. Sayfalama `p-paginator` (tablonun `[paginator]`'ı): liste sayfasında 10/25/50, ana sayfada 5; sayfa dışındaki seçili kayıtlar seçili kalır ve çubukta sayılır.
9. `Esc` ile seçimi bırakma hatası (uçtan uca testte bulundu): kapalı `p-confirmdialog`'un boş `alertdialog` düğümü yüzünden koşul hep doğru oluyordu. Kural "açık bir menü/popover/dialog var mı" şeklinde, yalnız görünür (`:not([hidden])`, boş olmayan) katmanlara bakacak; birim testine gerçek `p-confirmdialog` konağı eklenir.
10. Yönetim penceresindeki Renkler ve Etiketler listeleri de küçük `p-table` (sütunlar: ad, ton/kayıt sayısı, sıra, sil); düzenleme davranışı (kuyruk, Esc geri alma, `role="alert"` hatalar) korunur.
11. Başarı ölçütü: ekranda bakınca `p-table`; Renk ve Etiket sütun başlıklarında huni filtre düğmesi; sayfalayıcı; boş filtre sonucunda tablonun `emptymessage` şablonunda `Bu filtreyle kayıt yok` + `Filtreleri temizle`.

**Files:** `frontend/src/app/features/recordings/` (yeni: `recordings.page.ts`, `recordings-table.ts`, `list-return.ts` + spec'ler), `features/home/home.page.ts`, `features/home/history-list.ts` (içeriği `recordings-table`'a taşınır, dosya silinir), `features/home/filter-bar.ts` ve `history-row.ts` (kalkar), `app.routes.ts`, `app.ts` (logo/üst gezinti: `Kayıtlar` bağlantısı), `features/transcript/transcript.page.ts` (geri bağlantısı), `features/organizer/manage-dialog.ts`, ilgili spec'ler (davranış iddiaları taşınır, gevşetilmez).

- [ ] **Step 1:** PrimeNG MCP ile `table` (filter/menu, multiselect filter, paginator, selection, sort, lazy, emptymessage) ve `columnfilter`, `paginator` bileşenlerini incele; spec'leri yeni DOM'a göre güncelle/yaz → kırmızı.
- [ ] **Step 2:** Uygula (yalnız PrimeNG; `validate_usage`).
- [ ] **Step 3:** `cd frontend && npx ng test --watch=false` ve `npx ng build` → PASS.
- [ ] **Step 4: Commit(ler)** — `feat(frontend): recordings list as a p-table with column filters, paging and its own page`

### Task 15: Kayıt çekmecesi (drawer) ve Yenile düğmesi

Kullanıcı kararı (2026-10-30): listeden detaya girip dönünce liste baştan kuruluyor (~0,5 sn; API 30 ms, yavaş olan istemci tarafı). Çözüm: satıra basınca sağdan **`p-drawer`** açılır, liste hiç kapanmaz; veriyi taze tutmak için tablonun üstünde **Yenile** düğmesi. Bu karar, önbellek ve "Liste değişti · Göster" bildirimi fikirlerinin yerine geçer (ikisi de iptal).

1. Satıra tıklama / satırda `Enter` → çekmece. Satır sonunda ayrıca `Dökümü aç` simge düğmesi (`aria-label`: `<ad> dökümünü aç`) doğrudan `/t/:id`'ye gider. Ad hücresi tıklanabilir değil (Task 14 kararı).
2. Çekmece: `p-drawer` sağda, **büyük** (`min(94vw, 90rem)`; dar ekranda tam genişlik), modal, `Esc`/dışarı tıklama ile kapanır (Esc önce çekmeceyi kapatır, seçimi bırakmaz; kayıt metnini düzenlerken `Esc` yalnız düzenlemeyi iptal eder). İçerik **tam kayıt görünümüdür**: `TranscriptPage`'in gövdesi `TranscriptView` bileşenine çıkarılır (girdi: `id`; kendi `TranscriptState` + `OrganizationDraft` sağlayıcıları; başlık, meta, dışa aktarma, durum paneli, uyarılar, ses çubuğu, döküm blokları, sağ sütunda düzenleme kartı + Konuşmacılar). `/t/:id` sayfası ve çekmece aynı `TranscriptView`'i kullanır. Çekmece başlığında `Tam sayfada aç` (`/t/:id`) ve kapat düğmeleri. Çekmece kapanınca bekleyen kayıtlar kaydedilir (destroy-flush) ve ses durur. Yapışkan ses çubuğu çekmece içinde kendi kaydırma alanında çalışır. İçerik açılınca oluşturulur.
3. Adres: çekmece açıkken `?kayit=<id>` (diğer sorgu anahtarlarıyla birlikte). Açmak geçmişe girdi ekler, geri tuşu çekmeceyi kapatır; sayfa yenilenince ya da adres paylaşılınca aynı kayıtta açık gelir; bilinmeyen/silinmiş kimlik → çekmece kapanır + uyarı `Kayıt bulunamadı.`. `ListReturn`'a kaydedilen adresten `kayit` çıkarılır.
4. Çekmecede yapılan renk/etiket/not değişikliği satıra **yenileme istemeden** (aynı kayıt kimliğiyle yerinde) yansır; `GET /api/transcripts` tekrar çağrılmaz. Çekmeceyi kapatınca odak o satıra döner.
5. `Yenile`: tablonun üst çubuğunda `p-button` (`pi pi-refresh`, etiket `Yenile`, `[loading]`), listeyi yeniden çeker ve hemen uygular (kullanıcı eylemi). 2 sn'lik işlem-sırasında-yoklama kalır. Ana sayfadaki tabloda da aynı.
6. Önbellek ve bildirim yok. Satır başına popover/renk menüsü yok (tabloya tek paylaşılan örnek) — Task 14'te yapılıyor.
7. Spec'ler: satır tıklaması çekmeceyi açar ve `kayit` yazılır; geri tuşu kapatır; yenileme ile geri gelir; çekmecede not düzenleyince satırın not simgesi güncellenir ve ek liste isteği yapılmaz; `Yenile` yeniden çeker ve `loading` gösterir; `Esc` çekmeceyi kapatır, seçime dokunmaz; bilinmeyen `kayit` → uyarı; `Dökümü aç` gider ve geri adresinde `kayit` yok; tarayıcıda ekran görüntüleri (çekmece açık, yenile düğmesi, satır hover).

### Task 16: Yükleme durumları (iskelet satırlar, ilerleme çubuğu)

Kullanıcı geri bildirimi (2026-10-30): "hiçbir ekranda loading animation yok; tablo yüklenirken yok, sayfa yüklenirken yok; çok kötü UX". Yalnız PrimeNG (MCP ile doğrula: `table` loading/skeleton, `skeleton`, `progressbar`):
1. Kayıt tablosu (ana sayfa + /kayitlar): veri yokken ilk yükleme → `p-table`'ın belgelenmiş yükleme mekanizmasıyla (`[loading]` + yükleme gövdesi şablonu, sütun genişliklerine uygun `p-skeleton`, ~8 satır) iskelet satırlar; "Yükleniyor…" metni yok, boş tablo yok. `Yenile` düğmesi çalışırken `[loading]`; tablo `aria-busy="true"`. İşlem sırasındaki 2 sn'lik yoklamalar sessiz (iskelet/örtü yok). Hata durumu: mevcut mesaj + `Tekrar dene` p-button.
2. Detay sayfası ve çekmecedeki kayıt görünümü (`TranscriptView`): detay gelene kadar sayfa şeklinde iskelet (başlık + meta satırı, sağ sütunda düzenleme kartı, birkaç döküm bloğu, ses çubuğu); "Döküm bulunamadı" yalnız başarısız yüklemeden sonra.
3. Sayfa geçişleri: uygulama kabuğunda ince üst `p-progressbar` (`mode="indeterminate"`, `aria-label="Sayfa yükleniyor"`), router `NavigationStart → End/Cancel/Error` arasında görünür (tembel yüklenen parça dahil); ~150 ms'den kısa geçişlerde hiç görünmez.
4. Çekmece: kayıt henüz hazır değilken (doğrudan adres, liste yükleniyor) gövdede iskelet satırlar.
5. Yönetim penceresi: kullanım sayıları liste isteği dönene kadar `p-skeleton`.
6. İstek çalıştıran düğmeler meşgulken `[loading]`: toplu işlem çubuğu (renk/etiket/sil), tekli silme.
7. Erişilebilirlik: tablo için görünmez `aria-live="polite"` durum ("Yükleniyor…" / "Liste yüklendi"); iskeletler `aria-hidden`; `prefers-reduced-motion` açıksa iskelet animasyonu yok (`animation="none"`).
8. Spec'ler: veri gelmeden iskelet satırlar var, veri gelince kalkar; Yenile düğmesi yükleniyor durumu; detay sayfası iskelet → içerik; ilerleme çubuğu bekleyen geçişte 150 ms sonra görünür (sahte zamanlayıcı), hızlı geçişte görünmez; azaltılmış hareket. Tarayıcıda Playwright ile `/api/transcripts` ~1,5 sn geciktirilerek `table-loading.png` ve `detail-loading.png` ekran görüntüleri.

### Task 12: Uçtan uca doğrulama

**Files:** yok (yalnızca doğrulama; bulunan hata kendi görevine geri döner).

- [ ] **Step 1:** `dotnet test backend/SmartTranscribe.slnx` ve `cd frontend && npx ng test --watch=false && npx ng build` → hepsi PASS, derleme uyarısız.
- [ ] **Step 2:** Uygulamayı sahte dökümle çalıştır (`SmartTranscibe.ps1 -Mode Fake`), tarayıcıda `http://localhost:4310`:
  - Bir kayda renk + iki etiket + not ver; listede çizgi, `· ● <ad>`, rozetler, not düğmesi ve açılır not görünür.
  - `Önemli` + `Ünal Bey` filtresi; sayfayı yenile → filtre korunur; `Filtreleri temizle`.
  - Üç kayıt seç → `Renk ▾ Yapıldı` → `Geri al`; `Etiket ▾` ile yeni etiket oluştur ve ekle; tek tıkla çizgiden renk.
  - Bir kayıt işlenirken detay sayfasında not yaz → iş bitince not duruyor.
  - Yönetim penceresinde bir rengi sil → listede o renk hiçbir kayıtta görünmüyor.
  - Klavyeyle: Tab ile çizgi düğmesi, onay kutuları, menüler; `Esc` seçimi bırakır.
- [ ] **Step 3:** Ekran okuyucu metinleri ve kontrast için AXE (tarayıcı eklentisi ya da `@axe-core` ile) ana sayfa ve detay sayfası → ihlal yok.

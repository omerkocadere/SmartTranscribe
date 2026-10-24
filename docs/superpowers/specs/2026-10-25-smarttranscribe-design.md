# SmartTranscribe — Tasarım Dokümanı

Tarih: 2026-10-25
Durum: Onaylandı (2026-10-25)

## 1. Amaç ve neden

Kullanıcı telefon görüşmelerini kaydediyor; bazen de bir mekânda birden fazla kişinin (5 kişiye kadar) konuştuğu ortamları telefonla kaydediyor. Bu kayıtların **Türkçe konuşmadan Türkçe metne** en yüksek doğrulukla, **saat damgası** ve **konuşmacı ayrımıyla** dökülmesi gerekiyor. Kayıtlar 1–2 saate kadar uzayabiliyor.

Kullanıcının bilgisayarı yerel model çalıştırmak için zayıf (GTX 1650 Ti 4 GB, eski sürücü), bütçesi de kısıtlı. Bu yüzden döküm işi ucuz ve kaliteli bir bulut API'sine yaptırılıyor; uygulama sadece kullanıcının kendi bilgisayarında çalışıyor.

**Başarı:** Kullanıcı bir kaydı sürükleyip bırakır, birkaç dakika içinde `[00:03:12] Ahmet: ...` biçiminde, kişileri doğru ayrılmış, okunabilir bir Türkçe metin alır; metni gerekirse düzeltip TXT/SRT/Word olarak indirir.

## 2. Hedefler, hedef olmayanlar, anti-hedefler

**Hedefler**
- Türkçe → Türkçe döküm, MAI-Transcribe-2 ile (Azure Speech, doğrudan).
- Saat damgası ve konuşmacı ayrımı.
- 2 saate kadar kayıtları tek seferde işlemek.
- Konuşmacılara isim verme, metni elle düzeltme.
- TXT, SRT, DOCX dışa aktarım.
- Geçmiş dökümlerin listesi.
- Güzel, koyu temalı (dark mode) bir arayüz.

**Hedef olmayanlar**
- Başka dile çeviri.
- Başka bir sağlayıcıya otomatik geçiş (Scribe, OpenRouter vb.). Kullanıcı açıkça istemedi: "over engineering'e girme".
- Yerel model (Whisper vb.).
- Gerçek zamanlı (canlı) döküm.
- Çok kullanıcılı yapı, giriş/oturum, internete açık sunucu.

**Anti-hedefler (teknik olarak çalışsa bile başarısızlık sayılır)**
- Ses kayıtlarının veya dökümlerin git'e girmesi ya da Azure dışında herhangi bir yere gönderilmesi. Bunlar kişisel telefon görüşmeleri.
- API anahtarının koda, git'e ya da frontend'e sızması.
- Kişi ayrımının sessizce bozuk gelmesi (ör. 2 saatlik kaydın parçalarında konuşmacı numaralarının karışması) ve kullanıcının bunu fark etmemesi.

## 3. Kısıtlar

- **Sağlayıcı:** Sadece Azure Speech üzerinden MAI-Transcribe-2. Fiyat: 2026 sonuna kadar 0.10 USD / ses saati. Model şu an preview; SLA yok.
- **Bölge:** `northeurope`. MAI-Transcribe'ı destekleyen ve Türkiye'ye en yakın bölge (destekleyenler: centralindia, eastus, northeurope, southeastasia, westus, westus2).
- **API:** `POST https://{resource}.cognitiveservices.azure.com/speechtotext/transcriptions:transcribe?api-version=2025-10-15`, `multipart/form-data`, başlık `Ocp-Apim-Subscription-Key`.
  - `audio`: dosya. **2 saatten kısa ve 250 MB'tan küçük** olmalı. Formatlar: WAV, MP3, FLAC.
  - `definition`: JSON.
    ```json
    {
      "locales": ["tr"],
      "diarization": { "enabled": true },
      "enhancedMode": {
        "enabled": true,
        "model": "MAI-Transcribe-2",
        "modelOptions": { "timestamps": "segment", "transcribeStyle": "clean" }
      },
      "phraseList": { "phrases": ["Ünal Bey", "..."] }
    }
    ```
  - Cevap: `durationMilliseconds`, `combinedPhrases[]`, `phrases[]`. Her phrase'de `offsetMilliseconds`, `durationMilliseconds`, `text`, `locale`, `confidence`, `speaker` (diarization açıksa, 0'dan başlayan tam sayı).
- **Bilinen risk:** Kullanıcı raporlarına göre MAI'nin kişi ayrımı ~31 dakikanın üstündeki kayıtlarda HTTP 503 (`diarization_unavailable`) veya 408 dönebiliyor. Sonradan 47 dakikalık bir kayıtta çalıştığı da raporlandı. Microsoft düzeltmeyi doğrulamadı.
- **Örnek kayıt:** M4A (AAC), mono, 44.1 kHz, 128 kbps. Telefon kayıtları mono geliyor; kanal ayrımıyla kişi ayırma mümkün değil.
- **Yerel araçlar:** ffmpeg 9.0.1 (winget, PATH'te), .NET 10 SDK, Node 26, npm 12, Angular CLI 22.
- **Kullanıcının alıştığı stack** (KuyumSmart projesinden): Angular 22, PrimeNG 22, `@primeuix/themes` 3, Tailwind CSS 4 + `tailwindcss-primeui`, TypeScript 6, .NET backend.

## 4. Kullanıcının verdiği kararlar

- Türkçe konuşma → Türkçe metin.
- Model: MAI-Transcribe-2, doğrudan Azure üzerinden ("best practice ne ise").
- Hata durumunda başka sağlayıcıya otomatik geçiş **yok**.
- Frontend: Angular + PrimeNG. Arayüz frontend-design skill'iyle, özenli ve güzel yapılacak.
- **Dark mode.**
- Git kullanılacak.
- Saat damgası ve kişi damgası isteniyor.

## 5. Benim verdiğim kararlar (kullanıcı "best practice" dedi)

Bunlar kullanıcıya gösterilecek; itiraz ederse değişir.

1. **Mimari:** İki parça, tek repo.
   - `backend/`: .NET 10 Minimal API (`SmartTranscribe.Api`). Azure anahtarını tutar, ffmpeg'i çalıştırır, Azure'u çağırır, sonuçları diske yazar.
   - `frontend/`: Angular 22 standalone + PrimeNG 22 + Tailwind 4. Angular dev server `/api` isteklerini backend'e proxy'ler.
   - Sadece `localhost`'ta çalışır. Kimlik doğrulama yok.
2. **Anahtar yönetimi:** `dotnet user-secrets` (`Azure:Speech:Key`, `Azure:Speech:Endpoint`). Repo içinde gizli bilgi yok. `appsettings.json` sadece gizli olmayan varsayılanları içerir.
3. **Ses dönüştürme:** Her yüklenen dosya ffmpeg ile **16 kHz mono FLAC**'a çevrilir. Kaynak zaten sıkıştırılmış olduğu için ikinci bir kayıplı sıkıştırma yapılmaz. Ölçüm: yaklaşık 1.9 MB/dakika, yani 2 saat ≈ 230 MB. Sonuç **240 MB'ı aşarsa** aynı dosya 16 kHz mono **MP3 96 kbps**'e çevrilir.
   - Kullanıcı "sıkıştırmak daha ucuz, hızlı ve kaliteliyse sıkıştır" dedi. Değerlendirme:
     - Azure ses **süresine** göre ücret alıyor, dosya boyutuna değil; sıkıştırma maliyeti düşürmez.
     - MAI'nin işlem süresi de sese bağlı; sıkıştırma sadece yükleme süresini kısaltır.
     - Kayıplı sıkıştırma kaliteyi artırmaz, en iyi ihtimalle korur.
   - Bu yüzden kayıpsız FLAC (zaten sıkıştırılmış bir format) varsayılan. Ses yine de 16 kHz monoya indirildiği için orijinal dosyaya göre küçülür.
4. **2 saat sınırı:** Süre ffprobe ile okunur.
   - Süre ≤ 1 saat 59 dakika: tek istek.
   - Daha uzunsa: eşit parçalara bölünür (her biri < 1 saat 55 dakika); her parça ayrı istekle gönderilir, saat damgaları parça başlangıcına göre kaydırılarak birleştirilir. Ekranda ve döküm kaydında açık bir uyarı gösterilir: "Kayıt X parçaya bölündü; parçalar arasında konuşmacı numaraları eşleşmeyebilir." Konuşmacılar parça önekiyle ayrı tutulur (ör. `P1-Konuşmacı 1`, `P2-Konuşmacı 1`). Böylece karışıklık sessiz olmaz, görünür olur.
5. **Kişi ayrımı hatası:** Azure kişi ayrımı yüzünden hata dönerse (503/408 veya `diarization_unavailable`) iş "Başarısız" olur. Ekranda anlaşılır bir Türkçe mesaj ve iki buton çıkar:
   - **"30 dakikalık parçalarla tekrar dene":** Kayıt 30 dakikalık parçalara bölünür; her parça kişi ayrımıyla ayrı gönderilir. Konuşmacılar parça önekiyle ayrı tutulur (`P1-Konuşmacı 1`, `P2-Konuşmacı 1`, …), birleştirme kuralı 4. maddedeki gibi.
     - Parçalar arasında aynı kişiyi eşlemek için ayrı bir özellik yok. Kullanıcı iki konuşmacıya **aynı ismi** verdiğinde ikisi metinde tek kişi gibi görünür ve aynı rengi alır. İsim verme ekranı bu eşleştirmeyi de görmüş olur.
     - Bir parça başarısız olursa iş başarısız olur; tekrar denemede başarılı parçalar yeniden gönderilmez (`azure-raw-p{n}.json` diskte durur).
   - **"Kişi ayrımı olmadan tekrar dene".**

   Otomatik tekrar veya başka sağlayıcı yok. Geçici hatalarda (429, 5xx ama diarization dışı) en fazla 2 kez üstel bekleme ile tekrar denenir.

   **Hatanın nasıl anlaşıldığı:**
   - **Açık hata:** Azure hata kodu döndürür. 503 + `diarization_unavailable`, veya kişi ayrımı açıkken 408 → "kişi ayrımı hatası" sınıfı. Diğer 429/5xx → "geçici hata". Kalan 4xx → "kalıcı hata". Sınıflandırma birim testleriyle kapsanır.
   - **Sessiz hata uyarısı:** Kişi ayrımı açıkken cevapta **tek bir konuşmacı** varsa iş başarılı sayılır, ama döküm ekranında sarı bir uyarı çıkar: "Kayıtta tek konuşmacı bulundu; birden fazla kişi konuştuysa kişi ayrımı başarısız olmuş olabilir." Uyarının yanında aynı iki tekrar butonu bulunur. Daha ince sezgisel tespitler (yanlış atanmış cümle vb.) yanlış alarm üreteceği için yapılmaz. Kullanıcı ses oynatıcı ve blok konuşmacı seçicisiyle elle düzeltir.

   **Uygulama planının ilk adımı bir doğrulama testi:** Kullanıcının Azure anahtarı girildikten sonra bu dokümandaki `definition` JSON'u, örnek kayıt (`Eli 3.m4a`, 5.5 dk) ve mümkünse 30 dakikadan uzun gerçek bir kayıtla canlı API'ye gönderilir. `speaker` alanının geldiği ve Türkçe sonucun makul olduğu görülür. Uzun kayıtta kişi ayrımı tutarlı şekilde başarısız olursa varsayılan davranış "≥ 30 dakika ise baştan 30 dakikalık parçalarla gönder" olarak değiştirilir; kod bu kararı tek bir ayarla (`Transcription:DiarizationChunkMinutes`, boşsa parçalama yok) değiştirilebilir tutar.
6. **İş akışı:** Yükleme → iş kaydı oluşur → tek işçili arka plan kuyruğu (`Channel<T>` + `BackgroundService`) sırayla işler. Durumlar: `Kuyrukta → Dönüştürülüyor → Yazıya dökülüyor → Hazır / Başarısız`. Frontend durumu 2 saniyede bir sorgular (polling); SignalR/SSE yok, gerek yok.
7. **Depolama:** Veritabanı yok. Her iş için `data/transcripts/{id}/` klasörü:
   - `meta.json`: ad, oluşturma zamanı, süre, durum, hata, ayarlar, konuşmacı isimleri, tahmini maliyet.
   - `audio.flac` (veya `.mp3`): dönüştürülmüş ses. Arayüzde dinlemek için saklanır.
   - `azure-raw.json`: Azure'un ham cevabı. Hata ayıklama ve yeniden işleme için.
   - `transcript.json`: uygulamanın kendi modeli; kullanıcı düzenlemeleri buraya yazılır.

   Orijinal yüklenen dosya dönüştürmeden sonra silinir. `data/` git'e girmez.
8. **Döküm modeli:** Azure phrase'leri aynı konuşmacının art arda gelen cümleleri tek "konuşma bloğu" olacak şekilde birleştirilir (aradaki sessizlik 2 saniyeden kısaysa). Her blok: `start`, `end`, `speakerKey`, `text`. Konuşmacı isimleri ayrı bir sözlükte (`speakerKey → görünen ad`), varsayılan `Konuşmacı 1..n`.
9. **Varsayılan ayarlar (yükleme ekranında değiştirilebilir):**
   - Kişi ayrımı: açık.
   - Stil: `clean` (eee/ııı gibi dolgu kelimeleri atar). Alternatif `verbatim`.
   - İsim/terim listesi: boş, serbest metin (virgül veya satır ile ayrılmış).
   - Dil: sabit `tr`.
10. **Arayüz (frontend-design skill'iyle):**
    - **Sadece koyu tema**; açık tema ve tema değiştirici yok. Kurulum KuyumSmart'taki desene uyar (`KuyumSmart-Saas/src/angular/src/app/app.config.ts`, `core/theme/kuyum-preset.ts`, `styles.css`):
      - `definePreset(Aura, …)` ile küçük, kendine ait bir preset; ham hex yok, hazır paletler.
      - `darkModeSelector: '.dark'`, `<html class="dark">` sabit.
      - `cssLayer: { name: 'primeng', order: 'theme, base, primeng' }`.
      - Tailwind 4 + `tailwindcss-primeui`, `@custom-variant dark`.
      - `provideHttpClient(withXhr())`: Angular 22'nin varsayılan Fetch backend'i yükleme ilerlemesini (upload progress) desteklemiyor; büyük dosya yüklerken ilerleme çubuğu için XHR şart.
    - **PrimeNG lisansı:** PrimeNG 22 geçerli lisans anahtarı ister; yoksa ekranın köşesinde kırmızı "Invalid license" uyarısı çıkar. Anahtar `providePrimeNG({ license })` ile verilir ve git'e girmeyen bir dosyada durur (`frontend/src/environments/license.local.ts`, örnek dosyası `license.local.example.ts` commit'lenir). Hangi anahtarın kullanılacağı bölüm 7'de.
    - **Ana ekran:** Büyük sürükle-bırak alanı ve yükleme ayarları. Altında geçmiş dökümler listesi: ad, tarih, süre, durum, tahmini maliyet, silme.
    - **Döküm ekranı:**
      - Üstte ses oynatıcı.
      - Altında konuşma blokları: `[00:03:12] Konuşmacı adı: metin`, her konuşmacı ayrı renk.
      - Bir bloğun zamanına tıklayınca ses oraya atlar; çalarken o anki blok vurgulanır.
      - Blok metni yerinde düzenlenebilir.
      - Her bloğun konuşmacısı küçük bir seçiciyle başka bir konuşmacıya atanabilir (yanlış atanmış konuşmaları düzeltmek için). Blokların kalıcı `id`'si vardır. Blok bölme ve birleştirme **kapsam dışı**; kullanım sırasında ihtiyaç çıkarsa sonra eklenir.
      - Konuşmacı isimleri bir panelden değiştirilir ve tüm metne anında yansır.
      - Değişiklikler otomatik kaydedilir (debounce).
      - Dışa aktar menüsü: TXT, SRT, DOCX.
    - Tüm arayüz metinleri Türkçe.
11. **Dışa aktarım:** Backend üretir.
    - TXT: `[hh:mm:ss] İsim: metin`, bloklar arası boş satır.
    - SRT: her blok bir altyazı girdisi; satırda `İsim: metin`.
    - DOCX: başlık, kayıt bilgisi (tarih, süre), sonra bloklar; isim kalın. Kütüphane: `DocumentFormat.OpenXml`.
12. **Maliyet gösterimi:** `süre (saat) × 0.10 USD`, "tahmini" etiketiyle. Fiyat `appsettings.json`'da ayarlanabilir.
13. **Yükleme limiti:** Backend en fazla 1 GB kabul eder. Kabul edilen formatlar ffmpeg'in okuyabildiği yaygın ses/video formatları (m4a, mp3, wav, aac, ogg, opus, amr, 3gp, flac, mp4, webm).
14. **Testler:**
    - Backend için xUnit: Azure cevabının modele çevrilmesi, blok birleştirme, parçalı birleştirmede zaman kaydırma, TXT/SRT üretimi, hata sınıflandırma (diarization hatası mı, geçici hata mı). Azure HTTP çağrısı için sahte `HttpMessageHandler`.
    - Gerçek Azure'a karşı testi kullanıcının örnek kaydıyla elle yaparız.
    - Frontend için temel bileşen testleri, sonra Playwright ile uçtan uca bir kontrol.
15. **Kurulum dokümanı:** `README.md` (Türkçe):
    - Azure hesabı açma, `northeurope`'ta "Speech" (Foundry/AI Services) kaynağı oluşturma.
    - Anahtarı ve endpoint'i `dotnet user-secrets` ile girme.
    - Tek komutla backend ve frontend'i başlatma.
16. **Çalıştırma:** Kökte bir `start.ps1`: backend'i ve frontend'i başlatıp tarayıcıyı açar.

## 6. Uygulayıcıya bırakılanlar

- Klasör ve sınıf yapısının detayları, endpoint isimleri (REST, `/api/...` altında).
- PrimeNG bileşen seçimleri, renk paleti, tipografi, animasyonlar. Hedef: özenli ve modern; jenerik "admin panel" görünümü olmasın.
- ffmpeg/ffprobe çağrılarının detayları (CliWrap veya `Process`).
- Debounce süreleri, polling aralığı ince ayarı.
- Konuşmacı renk paleti.

## 7. Kullanıcıya sorulup cevaplanan konular

- **PrimeNG lisans anahtarı:** KuyumSmart'ta kullanılan anahtar kullanılacak (kullanıcı kararı). Uygulayıcı anahtarı `KuyumSmart-Saas/src/angular/src/environments/environment.ts` dosyasındaki `primeUiLicenseKey` alanından alıp `frontend/src/environments/license.local.ts` dosyasına yazar. Bu dosya git'e girmez.

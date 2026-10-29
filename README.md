# SmartTranscribe

Türkçe ses kayıtlarını (telefon görüşmeleri, toplantılar) **saat damgalı** ve **konuşmacı ayrımlı** Türkçe metne döker.
Döküm işini Microsoft'un **MAI-Transcribe-2** modeli (Azure Speech) yapar; uygulama sadece senin bilgisayarında çalışır.

- Kaydı sürükle-bırak; m4a, mp3, wav, aac, ogg, opus, amr, 3gp, flac, mp4, webm (en fazla 1 GB, 2 saati aşan kayıtlar otomatik bölünür).
- `[00:03:12] Ünal Bey: …` biçiminde metin; zamana tıklayınca kayıt oradan çalar.
- Konuşmacılara isim ver, metni düzelt, bir bloğu başka konuşmacıya ata — hepsi otomatik kaydedilir.
- TXT, SRT (altyazı) ve Word olarak indir.

## Gereksinimler

- Windows, [.NET 10 SDK](https://dotnet.microsoft.com/download), [Node.js](https://nodejs.org) 22+
- ffmpeg: `winget install Gyan.FFmpeg`
- Azure Speech anahtarı (aşağıda)

## Azure kurulumu

1. https://azure.microsoft.com/free adresinden ücretsiz bir Azure hesabı aç.
2. Speech kaynağı oluştur: https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices
   - **Region:** North Europe (MAI-Transcribe sadece birkaç bölgede var)
   - **Pricing tier:** Free F0 çalışıyor (25.10.2026'da denendi); sorun çıkarsa Standard S0'a yükselt.
3. Kaynağı aç → **Keys and Endpoint** → **KEY 1**'i kopyala.
4. `backend/src/SmartTranscribe.Api/.env.example` dosyasını aynı klasöre `.env` adıyla kopyala ve anahtarı yaz:

   ```
   Azure__Speech__Endpoint=https://northeurope.api.cognitive.microsoft.com
   Azure__Speech__Key=<KEY 1>
   ```

## PrimeNG lisansı

PrimeNG 22 lisans anahtarı ister. `frontend/src/environments/license.local.example.ts` dosyasını
`license.local.ts` olarak kopyalayıp anahtarı yaz. (`SmartTranscibe.ps1` dosya yoksa kopyalar.)

## Çalıştırma

PowerShell 7 ve Windows Terminal gerekir.

```powershell
pwsh ./SmartTranscibe.ps1                # menü
pwsh ./SmartTranscibe.ps1 -Mode Azure    # menüsüz: gerçek Azure ile
pwsh ./SmartTranscibe.ps1 -Mode Fake     # menüsüz: Azure'a gitmeden, sahte dökümle dene
```

Menüde **1** gerçek Azure ile, **2** sahte dökümle açar, **3** açık kalan backend/arayüzü bulup kapatır.
Backend ve arayüz ayrı sekmelerde açılır; hazır olunca tarayıcıda http://localhost:4310 açılır.
Menüde **S** durumu gösterir, **K** açılan sekmeleri kapatır.

## Maliyet

MAI-Transcribe-2 2026 sonuna kadar **saat başına 0.10 USD** (2 saatlik kayıt ≈ 20 cent). Her dökümde tahmini maliyet görünür;
fiyat `backend/src/SmartTranscribe.Api/appsettings.json` → `Transcription:PricePerAudioHourUsd`.

## Gizlilik

- Kayıtlar sadece Azure'a (North Europe) gönderilir; başka hiçbir yere gitmez.
- Dönüştürülmüş ses, Azure cevabı ve döküm `data/` klasöründe durur. `data/`, `.env`, lisans dosyası ve ses dosyaları git'e girmez.

## Bilinen sınırlar

- MAI-Transcribe-2 şu an **preview**; Microsoft garanti vermiyor.
- Kişi ayrımı bazı uzun kayıtlarda hata verebiliyor. O zaman ekranda **"30 dakikalık parçalarla tekrar dene"** ve
  **"Kişi ayrımı olmadan tekrar dene"** butonları çıkar. Parçalı dökümde konuşmacılar `P1-Konuşmacı 1`, `P2-Konuşmacı 1`
  diye ayrı görünür; aynı kişiye aynı ismi verince tek kişi gibi görünürler.
- Uzun kayıtlarda bu sorun sık çıkarsa `appsettings.json` → `Transcription:DiarizationChunkMinutes` değerini `30` yap;
  30 dakikadan uzun kayıtlar baştan parçalanarak gönderilir.

## Geliştirme

```powershell
dotnet test --solution backend/SmartTranscribe.slnx      # backend testleri
npm test --prefix frontend -- --watch=false              # arayüz testleri

# Gerçek Azure'a karşı canlı test (küçük bir ücret çıkarır)
$env:SMARTTRANSCRIBE_LIVE_AUDIO = "C:\yol\kayit.m4a"
dotnet test --project backend/tests/SmartTranscribe.Api.Tests --filter-class "*LiveAzureTests" --output Detailed
```

Tasarım: `docs/superpowers/specs/2026-10-25-smarttranscribe-design.md` · Plan: `docs/superpowers/plans/2026-10-25-smarttranscribe.md`

# SmartTranscribe

Türkçe ses kayıtlarını (telefon görüşmeleri, toplantılar) saat damgalı ve konuşmacı ayrımlı Türkçe metne döker.
Döküm işini Microsoft'un **MAI-Transcribe-2** modeli (Azure Speech) yapar.

## Azure kurulumu

1. https://azure.microsoft.com/free adresinden ücretsiz bir Azure hesabı aç.
2. Speech kaynağı oluştur: https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices
   - **Region:** North Europe (MAI-Transcribe sadece birkaç bölgede var)
   - **Pricing tier:** Free F0 de çalışıyor (25.10.2026'da denendi); sorun çıkarsa Standard S0'a yükselt.
3. Kaynağı aç → **Keys and Endpoint** → **KEY 1**'i kopyala.
4. `backend/src/SmartTranscribe.Api/.env.example` dosyasını aynı klasöre `.env` adıyla kopyala ve anahtarı yaz:

   ```
   Azure__Speech__Endpoint=https://northeurope.api.cognitive.microsoft.com
   Azure__Speech__Key=<KEY 1>
   ```

   `.env` git'e girmez.

### Canlı test

Anahtarın çalıştığını gerçek bir kayıtla görmek için:

```powershell
$env:SMARTTRANSCRIBE_LIVE_AUDIO = "C:\yol\kayit.m4a"
dotnet test --project backend/tests/SmartTranscribe.Api.Tests --filter-class "*LiveAzureTests" --output Detailed
```

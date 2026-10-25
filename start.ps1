<#
.SYNOPSIS
  SmartTranscribe'ı başlatır: backend (http://localhost:5080) ve arayüz (http://localhost:4310).

.PARAMETER Fake
  Azure yerine sahte döküm istemcisini kullanır (ücretsiz deneme / arayüz geliştirme için).
#>
param([switch]$Fake)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$api = Join-Path $root 'backend/src/SmartTranscribe.Api'
$frontend = Join-Path $root 'frontend'
$shell = if (Get-Command pwsh -ErrorAction SilentlyContinue) { 'pwsh' } else { 'powershell' }

if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
    Write-Warning 'ffmpeg bulunamadı. Kurmak için: winget install Gyan.FFmpeg  (sonra terminali yeniden aç)'
    exit 1
}

if (-not $Fake -and -not (Test-Path (Join-Path $api '.env'))) {
    Write-Warning ".env yok: $api\.env.example dosyasını .env olarak kopyalayıp Azure anahtarını yaz (README → Azure kurulumu)."
}

$license = Join-Path $frontend 'src/environments/license.local.ts'
if (-not (Test-Path $license)) {
    Copy-Item (Join-Path $frontend 'src/environments/license.local.example.ts') $license
    Write-Warning "PrimeNG lisans anahtarı yok; $license dosyasına yaz. Yoksa ekranın köşesinde lisans uyarısı çıkar."
}

if (-not (Test-Path (Join-Path $frontend 'node_modules'))) {
    Write-Host 'Arayüz paketleri kuruluyor (ilk çalıştırma)...'
    npm ci --prefix $frontend
}

$fakeEnv = if ($Fake) { "`$env:Azure__Speech__UseFake='true'; " } else { '' }
Start-Process $shell -WorkingDirectory $root -ArgumentList '-NoExit', '-Command', "$fakeEnv dotnet run --project '$api'"
Start-Process $shell -WorkingDirectory $frontend -ArgumentList '-NoExit', '-Command', 'npm start'

Write-Host 'Başlatılıyor; arayüz hazır olunca tarayıcı açılacak...'
for ($i = 0; $i -lt 90; $i++) {
    try {
        Invoke-WebRequest -Uri 'http://localhost:4310' -UseBasicParsing -TimeoutSec 2 | Out-Null
        Start-Process 'http://localhost:4310'
        Write-Host 'SmartTranscribe hazır: http://localhost:4310'
        exit 0
    } catch {
        Start-Sleep -Seconds 2
    }
}
Write-Warning 'Arayüz 3 dakikada açılmadı; açılan pencerelerdeki hata mesajlarına bak.'

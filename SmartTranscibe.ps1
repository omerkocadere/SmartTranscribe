<#
.SYNOPSIS
    SmartTranscribe's one menu for what is done by hand: run it on this machine (with Azure, or with the fake
    transcription client) and close what a run left going. It goes back to the menu after each one; Q quits.

.DESCRIPTION
    1  Çalıştır · Azure ile — the backend (`dotnet watch`, http://localhost:5080) and the frontend (`npm start`,
       http://localhost:4310, which proxies /api to the backend). Transcription goes to Azure (MAI-Transcribe-2) and
       costs money; the key is read from backend/src/SmartTranscribe.Api/.env. A missing key is said here, not refused:
       the app still opens, and says so itself.
    2  Çalıştır · sahte dökümle — the same with Azure__Speech__UseFake=true in the backend's tab only: nothing is sent
       to Azure and nothing is paid, which is what trying the UI needs.
    3  Temizlik — closes what a run left going: the server on 5080 (with its `dotnet watch`), the one on 4310, an
       `ng serve` of this repo still building. It finds each by what it does, a port or a script, and never by process
       name alone, so an editor's node or an AI tool's dotnet is not touched; it lists what it found and closes only on
       "e" or a number. The same question is asked wherever a busy port stops a run (1-2).

    Before a run it checks what the old start script checked: ffmpeg on the PATH (refused without it: no recording can
    be converted), the PrimeNG license file (copied from its example when missing) and node_modules (`npm ci`).

    Each part opens in its own Windows Terminal tab; the fake setting lives only in the backend's tab. This window stays
    open: it says which mode is running and when each part is ready, opens the browser once the frontend answers, and
    then goes back to the menu (S = status, K = close what it opened; with -Mode it stays until K). Esc while the parts
    are still opening closes them again; so does Ctrl+C.
    A tab ends when this menu closes it: what runs under its shell is ended and the shell, which waits for a flag file
    once its command is over, exits with 0 — Terminal closes only a tab whose process ended normally. A command that ends
    or crashes by itself leaves its tab open, with its output and a note, until then.

.PARAMETER Mode
    Skips the menu: Azure, Fake or Cleanup.
#>

param(
    [ValidateSet("Azure", "Fake", "Cleanup")]
    [string]$Mode
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$frontendPath = Join-Path $PSScriptRoot "frontend"
$apiPath = Join-Path $PSScriptRoot "backend\src\SmartTranscribe.Api"
$apiPort = 5080
$webPort = 4310

# Opened for this script alone — a double-click, a shortcut: the window would vanish with whatever it last said.
$ownWindow = ([Environment]::GetCommandLineArgs() -join " ") -like "*$PSCommandPath*"

# The tabs run in pwsh, and this script leans on PowerShell 7 (ConvertFrom-Json -AsHashtable). Asked here rather than by
# #Requires, which refuses before a line runs: a double-clicked Windows PowerShell window would close without a word.
# Everything above this line must stay valid in Windows PowerShell 5.1.
if ($PSVersionTable.PSVersion.Major -lt 7) {
    Write-Host "SmartTranscibe.ps1 needs PowerShell 7. Start it from pwsh:  pwsh -File `"$PSCommandPath`"" -ForegroundColor Red
    if ($ownWindow) { Read-Host "Press Enter to close" | Out-Null }
    exit 1
}

# Tab colours by role, so the tab strip reads at a glance. Purple is for the fake backend alone.
$tabColors = @{ Backend = "#2B7CD3"; Fake = "#8764B8"; Frontend = "#2E9E5B" }

$modes = [ordered]@{
    Azure   = @{ Key = "1"; Group = "Çalıştır"; Title = "Azure ile"; Color = "Cyan"; Detail = "Gerçek döküm (ücretli), arayüz → localhost:$webPort" }
    Fake    = @{ Key = "2"; Group = "Çalıştır"; Title = "sahte dökümle"; Color = "Cyan"; Fake = $true; Detail = "Azure'a gidilmez, ücret yok; arayüzü denemek için" }
    Cleanup = @{ Key = "3"; Group = "Temizlik"; Title = "açık kalanları kapat"; Color = "Magenta"; Detail = "Açık kalan backend ve Angular'ı bulur ve sorar" }
}

# ─── Drawing ──────────────────────────────────────────────────────────────────

$boxWidth = 72
$turkish = [Globalization.CultureInfo]::GetCultureInfo("tr-TR")

function Write-BoxTop {
    param([string]$Title, [string]$Color = "DarkGray")
    $label = "─ $Title "
    Write-Host ("  ╭" + $label + ("─" * [Math]::Max(0, $boxWidth - 2 - $label.Length)) + "╮") -ForegroundColor $Color
}

function Write-BoxBottom {
    param([string]$Color = "DarkGray")
    Write-Host ("  ╰" + ("─" * ($boxWidth - 2)) + "╯") -ForegroundColor $Color
}

# Text/colour pairs written on the current line, no newline; returns how many characters that was. The one place that
# knows how a pair list is laid out: boxes, report lines and the live line all go through it. A colour may name a
# background too, "Black/Cyan" — that is how a key is drawn (see $keyColor).
function Write-Segments {
    param([string[]]$Parts)
    $length = 0
    for ($i = 0; $i -lt $Parts.Count; $i += 2) {
        $fore, $back = $Parts[$i + 1] -split '/', 2
        if ($back) { Write-Host $Parts[$i] -ForegroundColor $fore -BackgroundColor $back -NoNewline }
        else { Write-Host $Parts[$i] -ForegroundColor $fore -NoNewline }
        $length += $Parts[$i].Length
    }
    $length
}

# A key to press is drawn as a block of its own, so it never runs into the words around it.
$keyColor = "Black/Cyan"

# A question and its answers as a table, one answer per line — two answers as much as five: the key as a block in a column
# of its own, then what it does.
#   Write-Question "Kapatılsın mı?" @(@("E", "Evet, kapat"), @("Enter", "Hayır, vazgeç"))
function Write-Question {
    param([string]$Question, [object[]]$Options)
    $width = ($Options | ForEach-Object { $_[0].Length } | Measure-Object -Maximum).Maximum
    Write-Host ""
    Write-Host "  $Question" -ForegroundColor White
    foreach ($option in $Options) {
        [void](Write-Segments "    ", "Gray", " $($option[0]) ", $keyColor, (" " * ($width - $option[0].Length + 2)), "Gray", $option[1], "Gray")
        Write-Host ""
    }
}

# The line typed after the "›" mark, trimmed; $null when the input has ended. Read-Host adds a colon to a prompt of its
# own (Read-Host docs), so it is given none.
function Read-Answer {
    Write-Host "  › " -ForegroundColor Cyan -NoNewline
    $answer = Read-Host
    if ($null -eq $answer) { return $null }
    $answer.Trim()
}

# Asks Write-Question's question until one of its keys is typed — Enter is the key "Enter" — and returns that key, or
# $null when the input has ended.
function Read-Choice {
    param([string]$Question, [object[]]$Options)
    Write-Question $Question $Options
    while ($true) {
        $answer = Read-Answer
        if ($null -eq $answer) { return $null }
        $typed = if ($answer -eq "") { "Enter" } else { $answer }
        $hit = $Options | Where-Object { $_[0] -ieq $typed } | Select-Object -First 1
        if ($hit) { return $hit[0] }
        Write-Host "  Yukarıdaki tuşlardan birini yazın." -ForegroundColor Yellow
    }
}

# One row of a box, from text/colour pairs: Write-BoxRow -Border Cyan -Parts "1  ", "White", "Azure", "Cyan"
function Write-BoxRow {
    param([string]$Border = "DarkGray", [string[]]$Parts = @())
    Write-Host "  │ " -ForegroundColor $Border -NoNewline
    $length = Write-Segments $Parts
    Write-Host (" " * [Math]::Max(0, $boxWidth - 4 - $length)) -NoNewline
    Write-Host " │" -ForegroundColor $Border
}

function Write-Step {
    param([string]$Text, [string]$Mark = "›", [string]$Color = "DarkGray")
    Write-Host "  $Mark " -ForegroundColor $Color -NoNewline
    Write-Host $Text
}

# A report line told apart by role, not by line: text/colour pairs, indented like Write-Step.
# Write-Parts "✓ ", "Green", "Backend hazır", "White", "  0:12", "Cyan"
function Write-Parts {
    param([string[]]$Parts)
    Write-Host "  " -NoNewline
    [void](Write-Segments $Parts)
    Write-Host ""
}

$script:lastExit = 0
$script:launchParts = $null   # what 1-2 started from the menu, while it runs: the parts S reports on
$script:canCancel = -not [Console]::IsInputRedirected   # Esc can only be read from a keyboard
$clearWords = "clr", "cls", "clear"

# What ends an action and sends control back to the menu loop.
class MenuAbort : System.Exception { }

# Whatever ended — an action done, a refusal, an error — a menu this script shows is asked again: the next choice is one
# number away, so there is no "Enter to close". Run with -Mode, the one run is all there is.
function Exit-Script {
    param([int]$Code)
    $script:lastExit = $Code
    Write-Host ""
    if ($script:menuLoop) { throw [MenuAbort]::new() }
    if ($ownWindow) { Read-Host "  Kapatmak için Enter" | Out-Null }
    exit $Code
}

function Stop-WithError {
    param([string[]]$Lines)
    Write-Host ""
    foreach ($line in $Lines) { Write-Host "  $line" -ForegroundColor Red }
    Exit-Script 1
}

function Get-FullTitle { param([string]$Name) "$($modes[$Name].Group): $($modes[$Name].Title)" }

# Output that is piped or redirected has no screen to clear.
function Clear-Screen { try { Clear-Host } catch { } }

# ─── Menu ─────────────────────────────────────────────────────────────────────

function Show-Menu {
    Write-Host ""
    Write-BoxTop "SmartTranscribe — ne yapılsın?"
    $group = $null
    foreach ($name in $modes.Keys) {
        $m = $modes[$name]
        if ($m.Group -ne $group) {
            $group = $m.Group
            Write-BoxRow
            Write-BoxRow -Parts $group.ToUpper($turkish), "White"
        }
        Write-BoxRow -Parts "  ", "Gray", " $($m.Key) ", $keyColor, "  ", "Gray", ($m.Title.Substring(0, 1).ToUpper($turkish) + $m.Title.Substring(1)), $m.Color
        Write-BoxRow -Parts "       ", "Gray", $m.Detail, "DarkGray"
    }
    Write-BoxRow
    Write-BoxBottom
}

# The mode chosen, or $null for Q. The first time the menu is drawn and Enter means 1; asked again after an action it is
# not drawn over the result above it — M (or Enter) draws it — and Enter starts nothing. S (status of what 1-2 started)
# and K (close the tabs this window opened) are answered here, and offered only while there is something to show or close.
# The keys it answers to right now are listed above every prompt.
function Read-Mode {
    param([switch]$Again)
    if (-not $Again) { Show-Menu }
    while ($true) {
        $keys = @(, @("1-$($modes.Count)", "Menüdeki işlemlerden biri"))
        if (-not $Again) { $keys += , @("Enter", "1'i aç") }
        if ($script:launchParts) { $keys += , @("S", "Açılanlar çalışıyor mu, bak") }
        if ($script:started.Count -gt 0) { $keys += , @("K", "Açılan sekmeleri kapat") }
        if ($Again) { $keys += , @("M", "Menüyü yeniden göster") }
        $keys += @(@("C", "Ekranı temizle"), @("Q", "Çık"))
        Write-Question "Ne yapılsın?" $keys
        $answer = Read-Answer
        if ($null -eq $answer) { if ($Again) { return $null } else { exit 1 } }
        if ($answer -ieq "q") { return $null }
        # C (or clr / cls / clear): a clean screen with the menu on it.
        if ($answer -ieq "c" -or $answer -in $clearWords) { Clear-Screen; Show-Menu; continue }
        if ($script:launchParts -and $answer -in "s", "durum") { Show-Status $script:launchParts; Write-Host ""; continue }
        if ($script:started.Count -gt 0 -and $answer -in "k", "kapat") { Close-Started; Write-Host ""; continue }
        if ($Again -and ($answer -eq "" -or $answer -in "m", "menu", "menü")) { Show-Menu; continue }
        if ($answer -eq "") { $answer = "1" }
        $chosen = $modes.Keys | Where-Object { $modes[$_].Key -eq $answer }
        if ($chosen) { return $chosen }
        Write-Host "  Yukarıdaki tuşlardan birini yazın." -ForegroundColor Yellow
    }
}

# ─── Ports, leftovers ─────────────────────────────────────────────────────────

# The listener table straight from .NET: the Get-NetTCPConnection cmdlet answers the same question through CIM, slower, and
# this one runs every second while a launch waits.
function Test-Port {
    param([int]$Port)
    [bool]([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object Port -eq $Port)
}

# Polls $Condition every 200 ms until it holds or $Seconds pass; says whether it held.
function Wait-Until {
    param([scriptblock]$Condition, [double]$Seconds = 5)
    $deadline = (Get-Date).AddSeconds($Seconds)
    while (-not (& $Condition)) {
        if ((Get-Date) -ge $deadline) { return $false }
        Start-Sleep -Milliseconds 200
    }
    $true
}

# This script's folder under the temp directory — tab flags, ready times — made on first use.
function Get-WorkFolder {
    $folder = Join-Path ([IO.Path]::GetTempPath()) "SmartTranscribe"
    New-Item -ItemType Directory -Force $folder | Out-Null
    $folder
}

function Format-Age {
    param([datetime]$Since)
    $span = (Get-Date) - $Since
    if ($span.TotalHours -ge 1) { "{0} sa {1} dk" -f [int][Math]::Floor($span.TotalHours), $span.Minutes }
    elseif ($span.TotalMinutes -ge 1) { "{0} dk" -f [int][Math]::Floor($span.TotalMinutes) }
    else { "{0} sn" -f [int]$span.TotalSeconds }
}

# What this project leaves running, found by what each process does — the port it holds, the script it runs — and never
# by name alone: a node or a dotnet may be an editor's or an AI tool's (the Angular CLI's `ng.js mcp` is one). Each item
# is the top of its own process tree; Port is set for a server found by its port.
function Get-Leftovers {
    $processes = @{}
    foreach ($p in Get-CimInstance Win32_Process) { $processes[[int]$p.ProcessId] = $p }
    $repo = $PSScriptRoot.TrimEnd('\')

    # For the tabs this script opens, the flag file that closes them (see Start-Tab).
    $tabs = @{}
    foreach ($p in $processes.Values) {
        if ($p.Name -notin "pwsh.exe", "powershell.exe") { continue }
        $flag = Get-TabFlag (Get-ShellCommandText $p.CommandLine)
        if ($flag) { $tabs[[int]$p.ProcessId] = $flag }
    }

    $roots = @{}
    $add = {
        param($Process, [string]$What, $Port)
        $id = [int]$Process.ProcessId
        # Found twice — by its port and by its script — it stays the port's entry: only that one says which port it holds.
        if ($roots.ContainsKey($id) -and $roots[$id].Port) { return }
        $age = if ($Process.CreationDate) { Format-Age $Process.CreationDate } else { "" }
        # Inside one of this script's tabs it is closed through that tab, so the tab goes with it (see Stop-Leftovers).
        $shell = Get-AncestorIds $processes $id | Where-Object { $tabs.ContainsKey($_) } | Select-Object -First 1
        $flag = if ($shell) { $tabs[$shell] }
        $roots[$id] = [pscustomobject]@{ Pid = $id; What = $What; Port = $Port; Age = $age; Shell = $shell; Flag = $flag }
    }

    # A server on a port this project uses. A `dotnet watch` above it goes with it, or it would start the server again.
    $listeners = @(Get-NetTCPConnection -LocalPort $apiPort, $webPort -State Listen -ErrorAction SilentlyContinue)
    foreach ($server in @(@{ Port = $apiPort; What = "Backend" }, @{ Port = $webPort; What = "Angular" })) {
        $listener = $listeners | Where-Object LocalPort -eq $server.Port | Select-Object -First 1
        $owner = if ($listener) { $processes[[int]$listener.OwningProcess] }
        if (-not $owner) { continue }
        $root = $owner
        foreach ($id in @(Get-AncestorIds $processes $owner.ProcessId | Select-Object -Skip 1 -First 4)) {
            $parent = $processes[$id]
            if ($parent.Name -eq "dotnet.exe" -and $parent.CommandLine -match '\b(watch|run|exec)\b') { $root = $parent } else { break }
        }
        $how = if ($root.ProcessId -ne $owner.ProcessId) { "dotnet watch" } else { $owner.Name -replace '\.exe$', '' }
        & $add $root "$($server.What) ($how)" $server.Port
    }

    foreach ($p in $processes.Values) {
        $line = "$($p.CommandLine)"
        # npm's shim quotes the script path: `node "…\ng.js" serve`.
        if ($p.Name -eq "node.exe" -and $line -match 'ng\.js"?\s+(serve|build)' -and $line -notmatch 'mcp' -and
            $line.Replace('/', '\').IndexOf($repo, [StringComparison]::OrdinalIgnoreCase) -ge 0) { & $add $p "Angular derlemesi" $null }
    }

    # Never this window or what hosts it; and what sits under another found item goes with that one.
    $own = @(Get-AncestorIds $processes $PID)
    foreach ($id in @($roots.Keys)) {
        $above = @(Get-AncestorIds $processes $id | Select-Object -Skip 1)
        if ($id -in $own -or @($above | Where-Object { $roots.ContainsKey($_) }).Count -gt 0) { $roots.Remove($id) }
    }
    @($roots.Values | Sort-Object Pid)
}

# The ids from a process up to the top of its tree, itself first. Bounded: a process id can be reused, so a loop is possible.
function Get-AncestorIds {
    param([hashtable]$Processes, [int]$Id)
    $ids = [System.Collections.Generic.List[int]]::new()
    while ($Id -and $Processes.ContainsKey($Id) -and -not $ids.Contains($Id) -and $ids.Count -lt 25) {
        $ids.Add($Id)
        $Id = [int]$Processes[$Id].ParentProcessId
    }
    $ids
}

# Processes and everything under them (npm → node, dotnet watch → dotnet): taskkill /T, which "ends the specified
# process and any child processes started by it" (taskkill docs); several /PID in one call end them in one go. Not
# Process.Kill($true): on a pwsh → npm → cmd → node tree, the shape of an `npm start` tab, it can leave the last node
# running, and with it the dev server's port. One that is already gone is not an error; the callers that care look again
# afterwards.
function Stop-ProcessTree {
    param([int[]]$ProcessId)
    if (-not $ProcessId) { return }
    $targets = foreach ($id in $ProcessId) { "/PID"; $id }
    taskkill @targets /T /F 2>&1 | Out-Null
}

# Closes what Get-Leftovers found: a server inside one of this script's tabs through its tab, so the tab goes with it
# instead of staying open on a note nobody can act on (see Close-Shells); the rest by process tree.
function Stop-Leftovers {
    param([object[]]$Items)
    $inTabs = @($Items | Where-Object Shell | Group-Object Shell |
        ForEach-Object { [pscustomobject]@{ ProcessId = [int]$_.Name; Flag = $_.Group[0].Flag } })
    Close-Shells $inTabs
    Stop-ProcessTree @($Items | Where-Object { -not $_.Shell } | ForEach-Object { $_.Pid })
}

# Gets the ports free, or says why not. What holds one is named and closing it is one answer away — never on its own,
# since it may be work in progress (a transcription the backend is still waiting on). A server already on a port would
# make the new one fail in its tab, out of sight. Says whether they are free.
function Request-FreePorts {
    param([int[]]$Ports)
    while ($true) {
        if (-not ($Ports | Where-Object { Test-Port $_ })) { return $true }
        $busy = @(Get-Leftovers | Where-Object { $_.Port -in $Ports })
        if ($busy.Count -eq 0) { return $true }
        Write-Host ""
        foreach ($item in $busy) {
            Write-Parts "! ", "Yellow", "Port $($item.Port) dolu: ", "White", $item.What, "Yellow", " çalışıyor", "White", "   ($($item.Age) önce açıldı, PID $($item.Pid))", "DarkGray"
        }
        $answer = Read-Choice "Devam etmek için bunun kapanması gerekiyor. Kapatılsın mı?" @(
            @("E", "Evet, kapat"),
            @("Enter", "Hayır, vazgeç"))
        if ($answer -ne "E") { return $false }
        Stop-Leftovers $busy
        [void](Wait-Until { -not ($Ports | Where-Object { Test-Port $_ }) })
    }
}

function Assert-PortsFree {
    param([int[]]$Ports)
    if (-not (Request-FreePorts $Ports)) {
        Stop-WithError "Vazgeçildi: port boş değil. Açık kalanların hepsini menüden 3 bulup kapatır."
    }
}

# 3 — what a run left going: shown, and closed on request.
function Invoke-Cleanup {
    Write-Host ""
    Write-Step "Açık kalanlar aranıyor…"
    $found = @(Get-Leftovers)
    if ($found.Count -eq 0) {
        Write-Parts "✓ ", "Green", "Açık kalan yok", "Green", ": backend ve Angular kapalı.", "White"
        Exit-Script 0
    }
    Write-Host ""
    Write-Host "  Açık kalanlar:" -ForegroundColor White
    for ($i = 0; $i -lt $found.Count; $i++) {
        $item = $found[$i]
        $port = if ($item.Port) { "port $($item.Port)" } else { "" }
        Write-Parts "  ", "Gray", " $($i + 1) ", $keyColor, "  $($item.What.PadRight(30))", "White", $port.PadRight(12), "Yellow", "$($item.Age) önce açıldı, PID $($item.Pid)", "DarkGray"
    }
    $example = if ($found.Count -gt 1) { "1,2" } else { "1" }
    Write-Question "Hangileri kapatılsın?" @(
        @("E", "Hepsi"),
        @($example, "Yalnız yazdığınız numaralar"),
        @("Enter", "Hiçbiri"))
    $chosen = $null
    while ($null -eq $chosen) {
        $answer = Read-Answer
        if ($null -eq $answer -or $answer -eq "") { $chosen = @() }
        elseif ($answer -ieq "e") { $chosen = $found }
        elseif ($answer -match '^\d{1,4}([,\s]+\d{1,4})*$') {   # four digits: [int] must not overflow
            $numbers = @($answer -split '[,\s]+' | ForEach-Object { [int]$_ } | Sort-Object -Unique)
            $chosen = @($numbers | Where-Object { $_ -ge 1 -and $_ -le $found.Count } | ForEach-Object { $found[$_ - 1] })
            if ($chosen.Count -eq 0) { $chosen = $null }
        }
        if ($null -eq $chosen) { Write-Host "  E, Enter ya da listedeki numaralardan birini yazın." -ForegroundColor Yellow }
    }
    Write-Host ""
    if ($chosen.Count -eq 0) {
        Write-Step "Hiçbir şey kapatılmadı."
        Exit-Script 0
    }
    Stop-Leftovers $chosen
    [void](Wait-Until { -not ($chosen | Where-Object { Get-Process -Id $_.Pid -ErrorAction SilentlyContinue }) })
    $alive = @($chosen | Where-Object { Get-Process -Id $_.Pid -ErrorAction SilentlyContinue })
    if ($alive.Count -lt $chosen.Count) {
        Write-Parts "✓ ", "Green", "Kapatıldı", "Green", ": ", "White", "$($chosen.Count - $alive.Count)", "Cyan", " süreç ağacı.", "White"
    }
    foreach ($item in $alive) { Write-Parts "✗ ", "Red", "Kapanmadı: ", "Red", "$($item.What)  PID $($item.Pid)", "White" }
    Remove-ClosedTabs
    Exit-Script $(if ($alive.Count -gt 0) { 1 } else { 0 })
}

# What this window opened and 3 (or the user) has since closed is no longer its to show or close: S and K go by these.
function Remove-ClosedTabs {
    $commandLines = @(Get-CimInstance Win32_Process -Filter "Name='pwsh.exe'" | ForEach-Object { $_.CommandLine } | Where-Object { $_ })
    $script:started = @($script:started | Where-Object { $encoded = $_; $commandLines | Where-Object { $_.Contains($encoded) } })
    if ($script:started.Count -eq 0) { $script:launchParts = $null }
}

function Get-EnvValue {
    param([string]$Name)
    $file = Join-Path $apiPath ".env"
    if (-not (Test-Path $file)) { return $null }
    foreach ($line in Get-Content $file) {
        if ($line -match "^\s*$([regex]::Escape($Name))\s*=\s*(.*)$") { return $Matches[1].Trim().Trim('"') }
    }
    $null
}

# ─── Tabs and the status they report ──────────────────────────────────────────

$script:started = @()   # the encoded commands of the tabs this window opened and has not closed

# Windows Terminal puts a new tab in front of the one that opened it and has no "open in the background". So this
# window's own tab is found once, through UI Automation, by a title nothing else has, and each new tab is followed by
# a `focus-tab` back to it (see Start-Tab) — which keeps this window where the user is. Anywhere it cannot be found
# (another terminal, no UI Automation) nothing happens at all.
$script:homeTab = $null
$script:homeWindow = $null
$script:tabCondition = $null
$script:homeTried = $false

function Initialize-HomeTab {
    if ($script:homeTried) { return }
    $script:homeTried = $true
    # Not $env:WT_SESSION: a script opened by double-click is handed to Terminal by Windows, which cannot add that
    # variable to a process that is already running — it is empty there, set only in a tab Terminal started itself.
    # Terminal's own process is the test.
    if (-not (Get-Process WindowsTerminal -ErrorAction SilentlyContinue)) { return }
    $previousTitle = $Host.UI.RawUI.WindowTitle
    try {
        Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes -ErrorAction Stop
        $element = [System.Windows.Automation.AutomationElement]
        $scope = [System.Windows.Automation.TreeScope]
        $unique = "SmartTranscribe-" + [guid]::NewGuid().ToString("N")
        $Host.UI.RawUI.WindowTitle = $unique
        $script:tabCondition = [System.Windows.Automation.PropertyCondition]::new($element::ControlTypeProperty, [System.Windows.Automation.ControlType]::TabItem)
        $named = [System.Windows.Automation.AndCondition]::new($script:tabCondition, [System.Windows.Automation.PropertyCondition]::new($element::NameProperty, $unique))
        $windows = [System.Windows.Automation.PropertyCondition]::new($element::ClassNameProperty, "CASCADIA_HOSTING_WINDOW_CLASS")
        for ($try = 0; $try -lt 8 -and -not $script:homeTab; $try++) {
            Start-Sleep -Milliseconds 150
            foreach ($window in $element::RootElement.FindAll($scope::Children, $windows)) {
                $hit = $window.FindFirst($scope::Descendants, $named)
                if ($hit) { $script:homeTab = $hit; $script:homeWindow = $window; break }
            }
        }
    }
    catch { $script:homeTab = $null }
    finally { $Host.UI.RawUI.WindowTitle = $previousTitle }
}

# This window's tab index right now, or -1: tabs may have been closed or moved since it was found. Windows Terminal has
# no way to ask its own index, which is the only thing UI Automation is used for here.
function Get-HomeTabIndex {
    if (-not $script:homeTab) { return -1 }
    try {
        $tabs = $script:homeWindow.FindAll([System.Windows.Automation.TreeScope]::Descendants, $script:tabCondition)
        for ($i = 0; $i -lt $tabs.Count; $i++) {
            if ([System.Windows.Automation.Automation]::Compare($tabs[$i], $script:homeTab)) { return $i }
        }
    }
    catch { }
    -1
}

# What a shell was told to run: its command line with an encoded command decoded.
function Get-ShellCommandText {
    param([string]$CommandLine)
    $text = "$CommandLine"
    if ($text -match '-EncodedCommand\s+(\S+)') {
        try { $text += " " + [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($Matches[1])) } catch { }
    }
    $text
}

# The flag file a tab's shell waits for (Start-Tab appends the wait to every tab's command), read back out of what it
# was told to run — or nothing when the shell is not one of this script's tabs. The flag file is the mark of a tab, so
# a tab can be found and closed by a later run of this script too (see Get-Leftovers).
function Get-TabFlag {
    param([string]$CommandText)
    # Start-Tab doubles a quote inside the path (a user name like O'Brien), so a doubled quote is part of the match.
    if ($CommandText -match "-LiteralPath '((?:[^']|'')*tab-close-[0-9a-f]{32}\.flag)'") { $Matches[1].Replace("''", "'") }
}

# A Windows Terminal tab running $Command; returns its encoded command, which names the tab to Stop-Tabs. Encoded, so wt
# never reads a ';' in it as its own separator. After the command the shell waits for a flag file and then exits with 0
# (see Close-Shells for why): a command that ends or crashes by itself leaves the tab open with its output and a one-line
# note, until this window closes it.
function Start-Tab {
    param([string]$Title, [string]$Directory, [string]$Command, [string]$TabColor)
    Initialize-HomeTab
    $flag = Join-Path (Get-WorkFolder) "tab-close-$([guid]::NewGuid().ToString('N')).flag"
    $quoted = $flag.Replace("'", "''")
    $Command += "`nif (-not (Test-Path -LiteralPath '$quoted')) { Write-Host ''; Write-Host '[bitti — bu sekme menüdeki K ile kapanır; Ctrl+C ile kendin kullanabilirsin]' -ForegroundColor DarkGray }" +
        "`nwhile (-not (Test-Path -LiteralPath '$quoted')) { Start-Sleep -Milliseconds 500 }" +
        "`nexit 0"
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($Command))
    # -w 0 is "the most recently used window" (wt docs): this one, since the key that started this was just pressed here.
    # Windows Terminal gives a process no handle for its own window, so there is nothing better to target; with two
    # windows and the other used in between, the tabs open there.
    $wtArgs = @("-w", "0", "new-tab", "-d", $Directory, "--title", $Title, "--suppressApplicationTitle")
    if ($TabColor) { $wtArgs += @("--tabColor", $TabColor) }
    $wtArgs += @("pwsh", "-NoExit", "-EncodedCommand", $encoded)
    # The new tab takes the focus. wt's own `focus-tab -t N`, in the same command line (`wt new-tab … ; focus-tab -t 1` in
    # the command-line-arguments docs), puts it back on this window's tab: Terminal does both in order, with nothing to
    # wait for. Where the index is unknown the new tab simply keeps the focus.
    $homeIndex = Get-HomeTabIndex
    if ($homeIndex -ge 0) { $wtArgs += @(";", "focus-tab", "-t", "$homeIndex") }
    wt @wtArgs
    $script:started += $encoded
    $encoded
}

# The shells of the tabs started with these commands, as { ProcessId, Flag }. A tab Terminal has not got to yet has no
# shell: with -Await, which the callers that close a just-opened tab pass, a missing one is looked for again for up to
# 3 seconds.
function Find-TabShells {
    param([string[]]$Encoded, [switch]$Await)
    # Nothing to look for finds nothing.
    $Encoded = @($Encoded | Where-Object { $_ })
    if ($Encoded.Count -eq 0) { return }
    $deadline = (Get-Date).AddSeconds(3)
    while ($true) {
        $found = @(Get-CimInstance Win32_Process -Filter "Name='pwsh.exe'" | ForEach-Object {
            $commandLine = $_.CommandLine
            if ($commandLine -and ($Encoded | Where-Object { $commandLine.Contains($_) })) {
                [pscustomobject]@{ ProcessId = [int]$_.ProcessId; Flag = Get-TabFlag (Get-ShellCommandText $commandLine) }
            }
        })
        if ($found.Count -ge $Encoded.Count -or -not $Await -or (Get-Date) -ge $deadline) { return $found }
        Start-Sleep -Milliseconds 250
    }
}

# Closes tab shells ({ ProcessId, Flag }) the way Terminal wants. A shell killed from outside leaves its tab open with a
# non-zero exit code and a notice (`closeOnExit` "graceful", Windows Terminal profile docs). So what runs under each shell
# is ended, its flag file is laid, and the shell, which is waiting for that file (Start-Tab), exits with 0 by itself and
# Terminal closes the tab. A shell still there after a few seconds is ended too.
function Close-Shells {
    param([object[]]$Shells)
    $Shells = @($Shells)
    if ($Shells.Count -eq 0) { return }
    # A flag that cannot be laid leaves nothing to wait for: that shell is ended below.
    $waiting = @($Shells | Where-Object { try { [IO.File]::WriteAllText($_.Flag, ""); $true } catch { $false } })
    # What runs under the shells is ended twice: a shell closed right after it opened has not started its command at the
    # first look, and the command would keep the shell from ever seeing the flag.
    foreach ($seconds in 1.5, 3.5) {
        $everything = Get-CimInstance Win32_Process
        $below = foreach ($shell in $Shells) {
            $id = $shell.ProcessId
            $everything | Where-Object { $_.ParentProcessId -eq $id -and $_.Name -notin "conhost.exe", "OpenConsole.exe" } | ForEach-Object { $_.ProcessId }
        }
        Stop-ProcessTree @($below)
        if (Wait-Until { -not ($waiting | Where-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }) } -Seconds $seconds) { break }
    }
    Stop-ProcessTree @($Shells | Where-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue } | ForEach-Object { $_.ProcessId })
    foreach ($shell in $waiting) { Remove-Item -LiteralPath $shell.Flag -ErrorAction SilentlyContinue }
}

# Closes the tabs this window started — or only the given ones — and returns how many it found. -Await is for a tab opened
# a moment ago (see Find-TabShells).
function Stop-Tabs {
    param([string[]]$Encoded = $script:started, [switch]$Await)
    $shells = @(Find-TabShells $Encoded -Await:$Await)
    Close-Shells $shells
    $script:started = @($script:started | Where-Object { $_ -notin $Encoded })
    $shells.Count
}

# K: closes every tab this window opened.
function Close-Started {
    $closed = Stop-Tabs
    Write-Step "$closed sekme kapatıldı." -Mark "✓" -Color Green
    $script:launchParts = $null
}

# How long each part took to answer the last time it did, per mode ("Azure|Backend" → seconds): the wait shows it as the
# time to expect. Kept in the temp folder; a missing or unreadable file just means no estimate.
function Get-ReadyTimes {
    $file = Join-Path (Get-WorkFolder) "ready-times.json"
    try { $times = Get-Content $file -Raw -ErrorAction Stop | ConvertFrom-Json -AsHashtable } catch { $times = $null }
    if ($times -is [hashtable]) { $times } else { @{} }
}

function Save-ReadyTimes {
    param([hashtable]$Times)
    try { $Times | ConvertTo-Json | Set-Content (Join-Path (Get-WorkFolder) "ready-times.json") -Encoding utf8 }
    catch { }
}

function Format-Took { param([TimeSpan]$Span) "{0}:{1:00}" -f [int][Math]::Floor($Span.TotalMinutes), $Span.Seconds }

# One line of live progress, from text/colour pairs. Without -Final it stays open, and the next call rewrites it in place;
# Clear-LiveLine wipes it.
$liveWidth = 80

function Write-LiveLine {
    param([string[]]$Parts, [switch]$Final)
    Write-Host "`r  " -NoNewline
    $length = Write-Segments $Parts
    Write-Host (" " * [Math]::Max(0, $liveWidth - $length)) -NoNewline:(-not $Final)
}

function Clear-LiveLine { Write-Host ("`r" + (" " * $liveWidth) + "`r") -NoNewline }

# True once Esc is pressed. Nothing to read when the input is redirected (a test, a pipe).
function Test-CancelKey {
    if (-not $script:canCancel) { return $false }
    while ([Console]::KeyAvailable) {
        if ([Console]::ReadKey($true).Key -eq [ConsoleKey]::Escape) { return $true }
    }
    $false
}

# One second of waiting that answers Esc within a tenth of it. True when Esc was pressed.
function Wait-Tick {
    for ($tenth = 0; $tenth -lt 10; $tenth++) {
        Start-Sleep -Milliseconds 100
        if (Test-CancelKey) { return $true }
    }
    $false
}

# Waits for every part to answer, with a line that counts the time and a permanent line for each part as it comes up.
# Returns $true when Esc ended the wait, $false otherwise.
function Wait-Ready {
    param([object[]]$Parts, [string]$Mode)
    $limitMinutes = 4
    $start = Get-Date
    $waiting = [System.Collections.ArrayList]@($Parts)
    $times = Get-ReadyTimes
    $hint = if ($script:canCancel) { @("   ", "Gray", " Esc ", $keyColor, " iptal", "DarkGray") } else { @() }
    $live = $false
    while ($true) {
        foreach ($part in @($waiting)) {
            if (& $part.Ready) {
                if ($live) { Clear-LiveLine; $live = $false }
                $took = (Get-Date) - $start
                Write-Parts "✓ ", "Green", "$($part.Name) hazır", "White", "  $($part.Where)", "DarkGray", "  $(Format-Took $took)", "Cyan"
                $times["$Mode|$($part.Name)"] = [int]$took.TotalSeconds
                Save-ReadyTimes $times
                $waiting.Remove($part)
            }
        }
        if ($waiting.Count -eq 0 -or ((Get-Date) - $start).TotalMinutes -ge $limitMinutes) { break }
        # The estimate is the slowest of the parts still to come, as they took last time.
        $expected = ($waiting | ForEach-Object { $times["$Mode|$($_.Name)"] } | Where-Object { $_ } | Measure-Object -Maximum).Maximum
        $line = @("› ", "Yellow", "$(($waiting | ForEach-Object { $_.Name }) -join ', ') bekleniyor", "White", "  $(Format-Took ((Get-Date) - $start))", "Yellow")
        if ($expected) { $line += " / ~$(Format-Took ([TimeSpan]::FromSeconds($expected)))", "DarkGray" }
        Write-LiveLine ($line + $hint)
        $live = $true
        if (Wait-Tick) { Clear-LiveLine; return $true }
    }
    if ($live) { Clear-LiveLine }
    foreach ($part in $waiting) {
        Write-Step "$($part.Name) $limitMinutes dakikada açılmadı — '$($part.Tab)' sekmesine bakın." -Mark "✗" -Color Red
    }
    $false
}

function Show-Status {
    param([object[]]$Parts)
    foreach ($part in $Parts) {
        $name = $part.Name.PadRight(8)
        if (& $part.Ready) { Write-Step "$name çalışıyor  $($part.Where)" -Mark "✓" -Color Green }
        else { Write-Step "$name çalışmıyor — '$($part.Tab)' sekmesine bakın." -Mark "✗" -Color Red }
    }
}

# ─── Run ──────────────────────────────────────────────────────────────────────

# What a run needs that is not in the repo. ffmpeg is a refusal: without it no recording is converted, fake or not. The
# Azure key is a note: the app opens without it and says so itself.
function Assert-Prerequisites {
    param([bool]$Fake)
    if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
        Stop-WithError @("ffmpeg bulunamadı: kayıtlar dönüştürülemez, sunucular açılmadı.",
            "Kurmak için: winget install Gyan.FFmpeg  (sonra terminali yeniden açın)")
    }
    if (-not $Fake -and -not (Get-EnvValue "Azure__Speech__Key")) {
        Write-Parts "! ", "Yellow", "Azure anahtarı yok", "Yellow", ": backend\src\SmartTranscribe.Api\.env içinde Azure__Speech__Key boş.", "White"
        Write-Host "    .env.example'ı .env olarak kopyalayıp anahtarı yazın (README → Azure kurulumu); denemek için 2." -ForegroundColor DarkGray
    }

    $license = Join-Path $frontendPath "src\environments\license.local.ts"
    if (-not (Test-Path $license)) {
        Copy-Item (Join-Path $frontendPath "src\environments\license.local.example.ts") $license
        Write-Parts "! ", "Yellow", "PrimeNG lisans anahtarı yok", "Yellow", ": örnekten kopyalandı; anahtarı şuraya yazın:", "White"
        Write-Host "    $license" -ForegroundColor DarkGray
        Write-Host "    Yazılmazsa ekranın köşesinde lisans uyarısı çıkar." -ForegroundColor DarkGray
    }

    if (-not (Test-Path (Join-Path $frontendPath "node_modules"))) {
        Write-Step "node_modules yok, npm ci çalışıyor…"
        Push-Location $frontendPath
        try {
            npm ci
            if ($LASTEXITCODE -ne 0) { Stop-WithError "npm ci bitmedi (çıkış kodu $LASTEXITCODE) — yukarıya bakın; sunucular açılmadı." }
        }
        finally { Pop-Location }
    }
}

# 1–2: the backend and the frontend in tabs of their own; this window stays as the control window.
function Invoke-Launch {
    param([string]$Mode)
    $m = $modes[$Mode]
    $fake = [bool]$m.Fake
    Assert-PortsFree @($apiPort, $webPort)
    Assert-Prerequisites $fake

    $apiTab = if ($fake) { "Backend (sahte)" } else { "Backend" }
    $backendSetup = @()
    if ($fake) {
        $backendSetup += "`$env:Azure__Speech__UseFake = 'true'"
        $backendSetup += "Write-Host 'Sahte döküm — Azure''a gidilmez' -ForegroundColor Magenta"
    }
    $parts = @(
        [pscustomobject]@{ Name = "Backend"; Where = "http://localhost:$apiPort"; Tab = $apiTab; Ready = { Test-Port $apiPort } },
        [pscustomobject]@{ Name = "Frontend"; Where = "http://localhost:$webPort"; Tab = "Angular"; Ready = { Test-Port $webPort } }
    )
    $environmentLine = if ($fake) { "Sahte döküm — Azure'a gidilmez, ücret yok" } else { "Azure (MAI-Transcribe-2) — döküm ücretli" }

    # Esc ends the wait and closes what this run opened — only that, not tabs of an earlier run. Ctrl+C does the same, from
    # the first tab on: a tab left starting unseen would hold ports 5080/4310. $cancelled stays $null when the wait is
    # interrupted.
    $tabs = @()
    $cancelled = $null
    try {
        $tabs += Start-Tab $apiTab $apiPath (($backendSetup + "dotnet watch") -join "`n") $(if ($fake) { $tabColors.Fake } else { $tabColors.Backend })
        Start-Sleep -Milliseconds 500
        $tabs += Start-Tab "Angular" $frontendPath "npm start" $tabColors.Frontend

        Write-Host ""
        Write-BoxTop "SmartTranscribe — $(Get-FullTitle $Mode)" -Color $m.Color
        Write-BoxRow -Border $m.Color
        Write-BoxRow -Border $m.Color -Parts "Döküm     ", "Gray", $environmentLine, $(if ($fake) { "Magenta" } else { "Cyan" })
        Write-BoxRow -Border $m.Color -Parts "Arayüz    ", "Gray", "http://localhost:$webPort", "White"
        Write-BoxRow -Border $m.Color -Parts "API       ", "Gray", "http://localhost:$apiPort", "White"
        Write-BoxRow -Border $m.Color -Parts "Kayıtlar  ", "Gray", (Join-Path $PSScriptRoot "data"), "White"
        Write-BoxRow -Border $m.Color
        Write-BoxBottom -Color $m.Color
        Write-Host ""

        $cancelled = Wait-Ready $parts $Mode
    }
    finally {
        if ($cancelled -ne $false) { $closed = Stop-Tabs $tabs -Await }
    }
    if ($cancelled) {
        Write-Parts "! ", "Yellow", "Açılış iptal edildi", "Yellow", "; $closed sekme kapatıldı.", "White"
        Write-Host ""
        return
    }
    if (Test-Port $webPort) {
        Start-Process "http://localhost:$webPort"
        Write-Step "Tarayıcıda açıldı: http://localhost:$webPort" -Mark "✓" -Color Green
    }

    # Started from the menu, this window goes straight back to it — the next choice is one number away; S shows the status
    # again and K closes what was opened (Read-Mode offers both while there is something to show or close). With -Mode there
    # is no menu, so this window stays as the control window until K.
    Write-Host ""
    if ($script:menuLoop) {
        $script:launchParts = $parts
        return
    }
    while ($true) {
        Write-Question "Ne yapılsın?" @(@("Enter", "Açılanlar çalışıyor mu, bak"), @("K", "Açılan sekmeleri kapat"), @("C", "Ekranı temizle"))
        $answer = Read-Answer
        if ($null -eq $answer) { return }
        if ($answer -in "k", "kapat") { Close-Started; return }
        if ($answer -ieq "c" -or $answer -in $clearWords) { Clear-Screen }
        Show-Status $parts
    }
}

# A menu this script shows is asked again after each action, so the next choice is one number away; with -Mode the one
# run is all there is.
$script:menuLoop = -not $Mode
$again = $false
do {
    $script:lastExit = 0
    if ($script:menuLoop) {
        $Host.UI.RawUI.WindowTitle = "SmartTranscribe"
        $choice = Read-Mode -Again:$again
        if (-not $choice) { break }
        $again = $true
        $Mode = $choice
    }
    $Host.UI.RawUI.WindowTitle = "SmartTranscribe — $(Get-FullTitle $Mode)"
    try {
        if ($Mode -eq "Cleanup") { Invoke-Cleanup }
        else { Invoke-Launch $Mode }
    }
    catch [MenuAbort] { }
    catch {
        # Anything else that goes wrong in an action is said, and the menu is asked again: ending here would leave the
        # tabs this window opened with no way to close them. With -Mode there is no menu to go back to.
        if (-not $script:menuLoop) { throw }
        Write-Host ""
        Write-Host "  ✗ Beklenmeyen hata: $($_.Exception.Message)" -ForegroundColor Red
        Write-Host ""
        $script:lastExit = 1
    }
} while ($script:menuLoop)
exit $script:lastExit

# SmartTranscribe

> A full-stack web app that turns long phone-call and meeting recordings into **timestamped, speaker-labelled transcripts**. Built with **.NET 10** and **Angular 22**.

![.NET 10](https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white)
![Angular 22](https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)

Recordings of up to two hours go in; a clean `[00:03:12] Speaker: …` transcript comes out. Transcription is done by Microsoft's MAI-Transcribe-2 model (Azure Speech). Everything else, including audio processing, storage and the UI, runs on your own machine, so recordings never go anywhere except Azure.

![Home page with drag-and-drop upload and transcription settings](docs/screenshots/home.jpg)

![Transcript view with audio player, speaker labels and editing panel](docs/screenshots/transcript.jpg)

![Recordings list with colors, tags, notes, filters and bulk selection](docs/screenshots/recordings.jpg)

## Features

- **Multilingual:** transcribes the languages MAI-Transcribe-2 supports, with no language setting needed (tested with English and Turkish).
- **Drag-and-drop upload** for m4a, mp3, wav, aac, ogg, opus, amr, 3gp, flac, mp4 and webm (up to 1 GB). Recordings over two hours are split and merged automatically.
- **Interactive transcript:** click a timestamp to play the audio from there; the current block is highlighted while it plays.
- **Edit in place:** fix the text, rename speakers, move a block to another speaker. Changes autosave.
- **Organize:** colors (priority or status), tags and notes, with filtering, search, sorting, bulk actions and undo.
- **Export** to TXT, SRT (subtitles) and Word (DOCX).
- **Cost estimate** for each recording, and an offline *fake mode* so you can try the whole app without an Azure account.

## Tech stack

| Layer | Technology |
| --- | --- |
| Backend | .NET 10, ASP.NET Core Minimal API, `BackgroundService` + `Channel<T>`, `DocumentFormat.OpenXml`, ffmpeg |
| Frontend | Angular 22 (standalone components, signals, lazy routes), PrimeNG 22, Tailwind CSS 4, TypeScript, RxJS |
| Testing | xUnit v3 + `WebApplicationFactory` (backend), Vitest + jsdom (frontend) |
| External | Azure Speech, MAI-Transcribe-2 |

## Architecture

```mermaid
flowchart LR
    UI["Angular SPA<br/>PrimeNG · Tailwind"] -- "REST /api" --> API[".NET Minimal API"]
    API -- "enqueue job" --> Q["Channel queue"]
    Q --> W["BackgroundService worker"]
    W -- "ffprobe / ffmpeg" --> A["Normalize + chunk audio"]
    W -- "HTTPS" --> AZ["Azure Speech<br/>MAI-Transcribe-2"]
    W --> FS[("JSON file store")]
    API --> FS
```

Jobs move through `Queued → Converting → Transcribing → Ready / Failed`. The UI polls for status, so no SignalR or SSE is needed.

## Engineering highlights

**Backend**
- **Resilient pipeline.** Azure errors are classified as diarization, transient or permanent. Transient ones retry with exponential backoff. Speaker-separation failures never fail silently: the UI offers *retry in 30-minute chunks* or *retry without speaker separation*.
- **Long audio.** Every upload is normalized to 16 kHz mono FLAC (MP3 fallback above Azure's size limit). A `ChunkPlanner` splits recordings over the two-hour limit and merges the results with shifted timestamps.
- **Crash-safe jobs.** Interrupted jobs are re-queued on startup. Files are written to a temp file and renamed, with retries for Windows file locks, so no database is needed.
- **Clean seams.** Options pattern and DI throughout, with the transcription provider behind an `ITranscriptionClient` interface (real Azure client or a fake one).

**Frontend**
- **Modern Angular.** Standalone components, signals for state, lazy-loaded routes, a custom dark PrimeNG preset on top of Tailwind 4.
- **Details that matter.** Debounced autosave, upload progress (XHR instead of fetch), locale-aware search and sorting, reduced-motion support and focus management.
- **Accessible by design.** Keyboard and screen-reader friendly, audited with axe against WCAG AA.

**Quality**
- 120+ backend tests (unit and HTTP integration tests with a fake `HttpMessageHandler`) and 500+ frontend specs.
- Secrets and personal data stay out of git by design: `.env`, license files, audio and the `data/` folder are ignored.
- Conventional commits, with design specs and implementation plans kept in [`docs/`](docs).

## Getting started

**Requirements:** Windows, PowerShell 7, [.NET 10 SDK](https://dotnet.microsoft.com/download), [Node.js](https://nodejs.org) 22+, and ffmpeg (`winget install Gyan.FFmpeg`).

```powershell
# Try it without Azure: returns a canned two-speaker transcript, costs nothing
pwsh ./SmartTranscibe.ps1 -Mode Fake

# Real transcription
#   1. Copy backend/src/SmartTranscribe.Api/.env.example to .env and add your Azure Speech key
#      (create a Speech resource in a region that supports MAI-Transcribe, e.g. North Europe)
#   2. Copy frontend/src/environments/license.local.example.ts to license.local.ts
#      (PrimeNG 22 asks for a license key; the launcher creates the file if it is missing)
pwsh ./SmartTranscibe.ps1 -Mode Azure
```

The launcher starts the API on `localhost:5080` and the UI on `localhost:4310`. Run it without `-Mode` for an interactive menu.

```powershell
dotnet test --solution backend/SmartTranscribe.slnx      # backend tests
npm test --prefix frontend -- --watch=false              # frontend tests
```

## Project structure

```
backend/src/SmartTranscribe.Api    Minimal API: Transcripts, Organizer, Jobs, Azure, Audio, Export
backend/tests/                     xUnit tests
frontend/src/app/core              API clients, theme, i18n, shared helpers
frontend/src/app/features          home · recordings · transcript · organizer
docs/                              Design specs and implementation plans
```

## Notes

- MAI-Transcribe-2 is in **preview**, so Microsoft gives no guarantees. At the time of writing it costs $0.10 per audio hour.
- The interface text is currently in Turkish.

---

Built by [Omer Kocadere](https://github.com/omerkocadere).

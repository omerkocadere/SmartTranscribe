import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranscribeStyle } from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { formatClock } from '@core/format/time';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { ProgressBar } from 'primeng/progressbar';
import { SelectButton } from 'primeng/selectbutton';
import { Textarea } from 'primeng/textarea';
import { ToggleSwitch } from 'primeng/toggleswitch';

const MAX_BYTES = 2 ** 30;
const ACCEPT = '.m4a,.mp3,.wav,.aac,.ogg,.opus,.amr,.3gp,.flac,.mp4,.webm';
const sizeFormat = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${sizeFormat.format(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${sizeFormat.format(bytes / 1024 ** 2)} MB`;
  return `${sizeFormat.format(bytes / 1024 ** 3)} GB`;
}

/** Pick a file, check its details and settings, then start the transcription with one button. */
@Component({
  selector: 'app-upload-panel',
  imports: [FormsModule, Button, ToggleSwitch, SelectButton, Textarea, ProgressBar],
  host: { class: 'block' },
  template: `
    <section aria-labelledby="upload-title" class="rounded-3xl border border-surface-800 bg-surface-900/60 p-2 shadow-2xl shadow-black/30 backdrop-blur">
      <h2 id="upload-title" class="sr-only">Yeni kayıt yükle</h2>

      @if (file(); as f) {
        <div class="rounded-2xl border border-surface-700 px-5 py-5">
          <div class="flex items-center gap-4">
            <span class="grid size-12 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
              <i class="pi pi-headphones text-xl" aria-hidden="true"></i>
            </span>
            <div class="min-w-0 flex-1">
              <p class="truncate text-lg font-medium text-surface-0">{{ f.name }}</p>
              <p class="mt-1 flex flex-wrap gap-x-3 font-mono text-xs text-surface-400">
                <span>
                  <i class="pi pi-clock mr-1 text-[0.65rem]" aria-hidden="true"></i>
                  <span class="sr-only">Süre: </span>{{ durationLabel() }}
                </span>
                <span>· {{ size() }}</span>
              </p>
            </div>
            <p-button
              icon="pi pi-trash"
              severity="danger"
              [text]="true"
              [rounded]="true"
              ariaLabel="Dosyayı kaldır"
              [disabled]="uploading()"
              (onClick)="clear()"
            />
          </div>

          @if (progress() !== null) {
            <div class="mt-4" aria-live="polite">
              <p-progressbar [value]="progress()!" [showValue]="false" styleClass="h-2" />
              <span class="mt-2 block font-mono text-xs text-surface-400">Yükleniyor… %{{ progress() }}</span>
            </div>
          }

          @if (error()) {
            <p role="alert" class="mt-4 flex items-start gap-2 text-sm text-red-300">
              <i class="pi pi-times-circle mt-0.5" aria-hidden="true"></i>
              <span>{{ error() }}</span>
            </p>
          }
        </div>
      } @else {
        <label
          for="file-input"
          class="relative flex min-h-72 cursor-pointer flex-col items-center justify-center gap-4 overflow-hidden rounded-2xl border border-dashed px-6 pt-10 pb-20 text-center transition-colors"
          [class.border-primary]="dragging()"
          [class.bg-primary-500/5]="dragging()"
          [class.border-surface-700]="!dragging()"
          (dragover)="$event.preventDefault(); dragging.set(true)"
          (dragleave)="dragging.set(false)"
          (drop)="onDrop($event)"
        >
          <!-- Decorative waveform -->
          <svg class="pointer-events-none absolute inset-x-0 bottom-3 h-14 w-full text-primary/15" viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true">
            @for (bar of bars; track $index) {
              <rect [attr.x]="$index * 8 + 2" [attr.y]="30 - bar / 2" width="4" [attr.height]="bar" rx="2" fill="currentColor" />
            }
          </svg>

          <span class="grid size-14 place-items-center rounded-full bg-primary/15 text-primary">
            <i class="pi pi-microphone text-2xl" aria-hidden="true"></i>
          </span>
          <span class="font-display text-3xl text-surface-0">Kaydı buraya bırak</span>
          <span class="text-sm text-surface-400">ya da <span class="text-primary underline underline-offset-4">bilgisayarından seç</span> · m4a, mp3, wav ve diğerleri · en fazla 1 GB</span>
          <!-- Native on purpose: the whole drop zone is the label of this file input, and PrimeNG's FileUpload has no equivalent of that. -->
          <input id="file-input" type="file" class="sr-only" [accept]="accept" (change)="onPick($event)" />
        </label>
      }

      <div class="grid gap-5 px-4 pt-5 pb-4 md:grid-cols-[auto_auto_1fr] md:items-start">
        <div class="flex flex-col gap-2">
          <span id="diar-label" class="text-xs font-medium tracking-wide text-surface-400 uppercase">Kişi ayrımı</span>
          <div class="flex h-10 items-center gap-3">
            <p-toggleswitch [(ngModel)]="diarization" ariaLabelledBy="diar-label" />
            <span class="text-sm text-surface-300">{{ diarization() ? 'Açık' : 'Kapalı' }}</span>
          </div>
        </div>

        <div class="flex flex-col gap-2">
          <span id="style-label" class="text-xs font-medium tracking-wide text-surface-400 uppercase">Metin stili</span>
          <p-selectbutton
            [options]="styles"
            optionLabel="label"
            optionValue="value"
            [allowEmpty]="false"
            [(ngModel)]="style"
            ariaLabelledBy="style-label"
          />
        </div>

        <div class="flex flex-col gap-2">
          <label for="phrases" class="text-xs font-medium tracking-wide text-surface-400 uppercase">İsimler ve terimler</label>
          <textarea
            id="phrases"
            pTextarea
            rows="2"
            [autoResize]="true"
            [fluid]="true"
            placeholder="Ünal Bey, Eli, KuyumSmart"
            [(ngModel)]="phrases"
          ></textarea>
          <span class="text-xs text-surface-500">Özel isimleri doğru yazması için ipucu. Virgülle ayır.</span>
        </div>
      </div>

      <div class="px-4 pb-4">
        <p-button
          label="Yazıya dök"
          icon="pi pi-play"
          styleClass="w-full"
          [loading]="uploading()"
          [disabled]="!canStart()"
          (onClick)="start()"
        />
        @if (blocker(); as reason) {
          <p class="mt-2 text-center text-xs text-surface-500">{{ reason }}</p>
        }
      </div>
    </section>
  `,
})
export class UploadPanel {
  private readonly api = inject(TranscriptsApi);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);

  readonly diarization = signal(true);
  readonly style = signal<TranscribeStyle>('clean');
  readonly phrases = signal('');
  readonly file = signal<File | null>(null);
  /** undefined while the browser reads it, null when it cannot (amr, 3gp…); the server still accepts the file. */
  readonly durationMs = signal<number | null | undefined>(undefined);
  readonly error = signal<string | null>(null);

  protected readonly progress = signal<number | null>(null);
  protected readonly dragging = signal(false);
  protected readonly accept = ACCEPT;
  protected readonly styles = [
    { label: 'Temiz', value: 'clean' },
    { label: 'Birebir', value: 'verbatim' },
  ];
  protected readonly bars = Array.from({ length: 50 }, (_, i) => 8 + Math.round(Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23)) * 44));

  private readonly health = rxResource({ stream: () => this.api.health() });

  protected readonly uploading = computed(() => this.progress() !== null);
  protected readonly size = computed(() => formatBytes(this.file()?.size ?? 0));
  protected readonly durationLabel = computed(() => {
    const ms = this.durationMs();
    return ms === undefined ? 'okunuyor…' : ms === null ? '—' : formatClock(ms);
  });
  protected readonly blocker = computed(() => {
    const health = this.health.hasValue() ? this.health.value() : null;
    if (health && !health.azureConfigured) return 'Azure anahtarı ayarlanmamış; önce README’deki kurulumu tamamlayın.';
    if (health && !health.ffmpegAvailable) return 'ffmpeg bulunamadı; önce README’deki kurulumu tamamlayın.';
    return null;
  });
  protected readonly canStart = computed(() => !!this.file() && !this.uploading() && !this.blocker());

  select(file: File): void {
    if (file.size > MAX_BYTES) {
      this.messages.add({ severity: 'warn', summary: 'Dosya çok büyük', detail: "Dosya 1 GB'tan büyük olamaz." });
      return;
    }
    this.file.set(file);
    this.error.set(null);
    this.durationMs.set(undefined);
    this.readDuration(file);
  }

  clear(): void {
    this.file.set(null);
    this.error.set(null);
  }

  start(): void {
    const file = this.file();
    if (!file || this.uploading()) return;

    this.error.set(null);
    this.progress.set(0);
    this.api
      .upload(file, { diarization: this.diarization(), style: this.style(), phrases: this.phrases() })
      .subscribe({
        next: event => {
          if (event.type === HttpEventType.UploadProgress && event.total) {
            this.progress.set(Math.round((event.loaded / event.total) * 100));
          } else if (event.type === HttpEventType.Response && event.body) {
            this.progress.set(null);
            void this.router.navigate(['/t', event.body.id]);
          }
        },
        error: (err: HttpErrorResponse) => {
          this.progress.set(null);
          // 422: the server could not read the file; 503: ffmpeg is missing. Both come with a message for the user.
          const detail = (err.error as { detail?: string } | null)?.detail;
          if ((err.status === 422 || err.status === 503) && detail) {
            this.error.set(detail);
          } else {
            this.messages.add({ severity: 'error', summary: 'Yükleme başarısız', detail: 'Dosya sunucuya gönderilemedi. Uygulama çalışıyor mu?' });
          }
        },
      });
  }

  protected onPick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.select(file);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) this.select(file);
  }

  /** Reads only the header through the browser's own player; nothing is sent to the server. */
  private readDuration(file: File): void {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = (ms: number | null) => {
      URL.revokeObjectURL(url);
      audio.removeAttribute('src');
      if (this.file() === file) this.durationMs.set(ms);
    };
    // Some containers (webm, streamed recordings) report Infinity until fully played.
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration * 1000 : null);
    audio.onerror = () => done(null);
    audio.src = url;
  }
}

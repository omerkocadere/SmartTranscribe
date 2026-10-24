import { HttpEventType } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranscribeStyle } from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { MessageService } from 'primeng/api';
import { ProgressBar } from 'primeng/progressbar';
import { SelectButton } from 'primeng/selectbutton';
import { Textarea } from 'primeng/textarea';
import { ToggleSwitch } from 'primeng/toggleswitch';

const MAX_BYTES = 2 ** 30;
const ACCEPT = '.m4a,.mp3,.wav,.aac,.ogg,.opus,.amr,.3gp,.flac,.mp4,.webm';

@Component({
  selector: 'app-upload-panel',
  imports: [FormsModule, ToggleSwitch, SelectButton, Textarea, ProgressBar],
  host: { class: 'block' },
  template: `
    <section aria-labelledby="upload-title" class="rounded-3xl border border-surface-800 bg-surface-900/60 p-2 shadow-2xl shadow-black/30 backdrop-blur">
      <h2 id="upload-title" class="sr-only">Yeni kayıt yükle</h2>

      <label
        for="file-input"
        class="relative flex min-h-72 cursor-pointer flex-col items-center justify-center gap-4 overflow-hidden rounded-2xl border border-dashed px-6 pt-10 pb-20 text-center transition-colors"
        [class.border-primary]="dragging()"
        [class.bg-primary-500/5]="dragging()"
        [class.border-surface-700]="!dragging()"
        [class.pointer-events-none]="progress() !== null"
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

        @if (progress() === null) {
          <span class="grid size-14 place-items-center rounded-full bg-primary/15 text-primary">
            <i class="pi pi-microphone text-2xl" aria-hidden="true"></i>
          </span>
          <span class="font-display text-3xl text-surface-0">Kaydı buraya bırak</span>
          <span class="text-sm text-surface-400">ya da <span class="text-primary underline underline-offset-4">bilgisayarından seç</span> · m4a, mp3, wav ve diğerleri · en fazla 1 GB</span>
        } @else {
          <span class="font-display text-2xl text-surface-0">Yükleniyor…</span>
          <div class="w-full max-w-md" aria-live="polite">
            <p-progressbar [value]="progress()!" [showValue]="false" styleClass="h-2" />
            <span class="mt-2 block font-mono text-xs text-surface-400">%{{ progress() }}</span>
          </div>
        }
        <input id="file-input" type="file" class="sr-only" [accept]="accept" (change)="onPick($event)" />
      </label>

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

  protected readonly progress = signal<number | null>(null);
  protected readonly dragging = signal(false);
  protected readonly accept = ACCEPT;
  protected readonly styles = [
    { label: 'Temiz', value: 'clean' },
    { label: 'Birebir', value: 'verbatim' },
  ];
  protected readonly bars = Array.from({ length: 50 }, (_, i) => 8 + Math.round(Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23)) * 44));

  upload(file: File): void {
    if (file.size > MAX_BYTES) {
      this.messages.add({ severity: 'warn', summary: 'Dosya çok büyük', detail: "Dosya 1 GB'tan büyük olamaz." });
      return;
    }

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
        error: () => {
          this.progress.set(null);
          this.messages.add({ severity: 'error', summary: 'Yükleme başarısız', detail: 'Dosya sunucuya gönderilemedi. Uygulama çalışıyor mu?' });
        },
      });
  }

  protected onPick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.upload(file);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) this.upload(file);
  }
}

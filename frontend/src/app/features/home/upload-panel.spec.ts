import { HttpResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { summary } from '../../testing/fixtures';
import { formatBytes, UploadPanel } from './upload-panel';

describe('UploadPanel', () => {
  let http: HttpTestingController;
  let panel: UploadPanel;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), MessageService],
    });
    http = TestBed.inject(HttpTestingController);
    panel = TestBed.createComponent(UploadPanel).componentInstance;
  });

  it('rejects files over 1 GB without selecting them', () => {
    const toast = vi.spyOn(TestBed.inject(MessageService), 'add');
    const big = new File(['x'], 'huge.m4a');
    Object.defineProperty(big, 'size', { value: 2 ** 30 + 1 });

    panel.select(big);

    expect(panel.file()).toBeNull();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ detail: "Dosya 1 GB'tan büyük olamaz." }));
  });

  it('does not upload when a file is selected, only when started', () => {
    panel.select(new File(['x'], 'Eli 3.m4a'));

    http.expectNone('/api/transcripts');
    expect(panel.file()?.name).toBe('Eli 3.m4a');
  });

  it('sends chosen options and navigates to /t/:id after upload completes', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    panel.diarization.set(false);
    panel.style.set('verbatim');
    panel.phrases.set('Ünal Bey, Eli');
    panel.select(new File(['x'], 'Eli 3.m4a'));

    panel.start();

    const req = http.expectOne('/api/transcripts');
    const body = req.request.body as FormData;
    expect(body.get('diarization')).toBe('false');
    expect(body.get('style')).toBe('verbatim');
    expect(body.get('phrases')).toBe('Ünal Bey, Eli');
    req.event(new HttpResponse({ status: 202, body: summary('queued', { id: 'xyz' }) }));
    expect(navigate).toHaveBeenCalledWith(['/t', 'xyz']);
  });

  it('shows the server message on the card when the file cannot be read', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    panel.select(new File(['x'], 'bozuk.m4a'));

    panel.start();
    http
      .expectOne('/api/transcripts')
      .flush({ detail: 'Bu dosya okunamadı; bozuk ya da ses dosyası değil.' }, { status: 422, statusText: 'Unprocessable Entity' });

    expect(panel.error()).toBe('Bu dosya okunamadı; bozuk ya da ses dosyası değil.');
    expect(panel.file()?.name).toBe('bozuk.m4a');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('clear() removes the file and its error', () => {
    panel.select(new File(['x'], 'a.m4a'));
    panel.error.set('hata');

    panel.clear();

    expect(panel.file()).toBeNull();
    expect(panel.error()).toBeNull();
  });
});

describe('formatBytes', () => {
  it('uses B, KB, MB and GB with a Turkish decimal comma', () => {
    expect(formatBytes(24)).toBe('24 B');
    expect(formatBytes(18_750)).toBe('18,3 KB');
    expect(formatBytes(5 * 1024 ** 2)).toBe('5 MB');
    expect(formatBytes(1.5 * 1024 ** 3)).toBe('1,5 GB');
  });
});

import { HttpResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { summary } from '../../testing/fixtures';
import { UploadPanel } from './upload-panel';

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

  it('rejects files over 1 GB without calling the API', () => {
    const toast = vi.spyOn(TestBed.inject(MessageService), 'add');
    const big = new File(['x'], 'huge.m4a');
    Object.defineProperty(big, 'size', { value: 2 ** 30 + 1 });

    panel.upload(big);

    http.expectNone('/api/transcripts');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ detail: "Dosya 1 GB'tan büyük olamaz." }));
  });

  it('sends chosen options and navigates to /t/:id after upload completes', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    panel.diarization.set(false);
    panel.style.set('verbatim');
    panel.phrases.set('Ünal Bey, Eli');

    panel.upload(new File(['x'], 'Eli 3.m4a'));

    const req = http.expectOne('/api/transcripts');
    const body = req.request.body as FormData;
    expect(body.get('diarization')).toBe('false');
    expect(body.get('style')).toBe('verbatim');
    expect(body.get('phrases')).toBe('Ünal Bey, Eli');
    req.event(new HttpResponse({ status: 202, body: summary('queued', { id: 'xyz' }) }));
    expect(navigate).toHaveBeenCalledWith(['/t', 'xyz']);
  });
});

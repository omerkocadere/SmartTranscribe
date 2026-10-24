import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TranscriptsApi } from './transcripts-api';

describe('TranscriptsApi', () => {
  let api: TranscriptsApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(TranscriptsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uploads multipart with options and progress', () => {
    api.upload(new File(['x'], 'Eli 3.m4a'), { diarization: true, style: 'clean', phrases: 'Ünal Bey' }).subscribe();
    const req = http.expectOne('/api/transcripts');
    const body = req.request.body as FormData;
    expect(req.request.method).toBe('POST');
    expect((body.get('file') as File).name).toBe('Eli 3.m4a');
    expect(body.get('diarization')).toBe('true');
    expect(body.get('style')).toBe('clean');
    expect(body.get('phrases')).toBe('Ünal Bey');
    expect(req.request.reportProgress).toBe(true);
  });

  it('sends retry mode', () => {
    api.retry('abc', 'noDiarization').subscribe();
    const req = http.expectOne('/api/transcripts/abc/retry');
    expect(req.request.body).toEqual({ mode: 'noDiarization' });
  });

  it('builds audio and export urls', () => {
    expect(api.audioUrl('abc')).toBe('/api/transcripts/abc/audio');
    expect(api.exportUrl('abc', 'docx')).toBe('/api/transcripts/abc/export?format=docx');
  });
});

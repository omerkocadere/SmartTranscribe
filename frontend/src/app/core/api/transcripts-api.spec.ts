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

  it('puts the organization of one recording', () => {
    api.updateOrganization('abc', { colorId: 'c1', tagIds: ['t1'], note: 'Teklifi gönder' }).subscribe();
    const req = http.expectOne('/api/transcripts/abc/organization');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ colorId: 'c1', tagIds: ['t1'], note: 'Teklifi gönder' });
  });

  it('posts a bulk organize request and returns the result', () => {
    const body = { ids: ['a', 'b'], setColor: true, colorId: null, addTagIds: ['t1'], removeTagIds: [] };
    let result: unknown;
    api.bulkOrganize(body).subscribe((r) => (result = r));
    const req = http.expectOne('/api/transcripts/organization/bulk');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({ updated: ['a'], notFound: ['b'], failed: [] });
    expect(result).toEqual({ updated: ['a'], notFound: ['b'], failed: [] });
  });

  it('posts a bulk delete request and returns the result', () => {
    let result: unknown;
    api.bulkDelete(['a', 'b']).subscribe((r) => (result = r));
    const req = http.expectOne('/api/transcripts/bulk-delete');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ ids: ['a', 'b'] });
    req.flush({ deleted: ['a'], skipped: ['b'], notFound: [], failed: [] });
    expect(result).toEqual({ deleted: ['a'], skipped: ['b'], notFound: [], failed: [] });
  });

  it('builds audio and export urls', () => {
    expect(api.audioUrl('abc')).toBe('/api/transcripts/abc/audio');
    expect(api.exportUrl('abc', 'docx')).toBe('/api/transcripts/abc/export?format=docx');
  });
});

import { HttpClient, HttpEvent } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { Observable } from 'rxjs';
import {
  BulkDeleteResult,
  BulkOrganizeRequest,
  BulkOrganizeResult,
  DocumentUpdate,
  ExportFormat,
  Health,
  OrganizationUpdate,
  RetryMode,
  TranscriptDetail,
  TranscriptSummary,
  UploadOptions,
} from './models';

const BASE = '/api/transcripts';

@Service()
export class TranscriptsApi {
  private readonly http = inject(HttpClient);

  health(): Observable<Health> {
    return this.http.get<Health>('/api/health');
  }

  list(): Observable<TranscriptSummary[]> {
    return this.http.get<TranscriptSummary[]>(BASE);
  }

  get(id: string): Observable<TranscriptDetail> {
    return this.http.get<TranscriptDetail>(`${BASE}/${id}`);
  }

  upload(file: File, opts: UploadOptions): Observable<HttpEvent<TranscriptSummary>> {
    const form = new FormData();
    form.append('file', file, file.name);
    form.append('diarization', String(opts.diarization));
    form.append('style', opts.style);
    form.append('phrases', opts.phrases);
    return this.http.post<TranscriptSummary>(BASE, form, { reportProgress: true, observe: 'events' });
  }

  updateDocument(id: string, body: DocumentUpdate): Observable<void> {
    return this.http.put<void>(`${BASE}/${id}/document`, body);
  }

  retry(id: string, mode: RetryMode): Observable<TranscriptSummary> {
    return this.http.post<TranscriptSummary>(`${BASE}/${id}/retry`, { mode });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${BASE}/${id}`);
  }

  updateOrganization(id: string, body: OrganizationUpdate): Observable<void> {
    return this.http.put<void>(`${BASE}/${id}/organization`, body);
  }

  bulkOrganize(body: BulkOrganizeRequest): Observable<BulkOrganizeResult> {
    return this.http.post<BulkOrganizeResult>(`${BASE}/organization/bulk`, body);
  }

  bulkDelete(ids: string[]): Observable<BulkDeleteResult> {
    return this.http.post<BulkDeleteResult>(`${BASE}/bulk-delete`, { ids });
  }

  audioUrl(id: string): string {
    return `${BASE}/${id}/audio`;
  }

  exportUrl(id: string, format: ExportFormat): string {
    return `${BASE}/${id}/export?format=${format}`;
  }
}

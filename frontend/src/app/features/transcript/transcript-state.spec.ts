import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ConfirmationService, MessageService } from 'primeng/api';
import { detail, summary } from '../../testing/fixtures';
import { TranscriptState } from './transcript-state';

describe('TranscriptState', () => {
  let state: TranscriptState;
  let http: HttpTestingController;
  let confirm: ConfirmationService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), TranscriptState, ConfirmationService, MessageService],
    });
    state = TestBed.inject(TranscriptState);
    http = TestBed.inject(HttpTestingController);
    confirm = TestBed.inject(ConfirmationService);
  });

  it('activeBlockId follows current time', () => {
    state.load(detail());
    state.setCurrentTime(3000);
    expect(state.activeBlockId()).toBe('b00002');
    state.setCurrentTime(2200);
    expect(state.activeBlockId()).toBeNull();
    state.setCurrentTime(100);
    expect(state.activeBlockId()).toBe('b00001');
  });

  it('retry on a ready transcript asks for confirmation first', async () => {
    const ask = vi.spyOn(confirm, 'confirm');
    state.load(detail());

    void state.retry('same');

    expect(ask).toHaveBeenCalledOnce();
    http.expectNone('/api/transcripts/abc/retry');

    ask.mock.calls[0][0].accept!();
    http.expectOne('/api/transcripts/abc/retry').flush(summary('queued'));
  });

  it('retry on a failed transcript does not ask', () => {
    const ask = vi.spyOn(confirm, 'confirm');
    state.load({ ...detail(), status: 'failed', failureKind: 'diarizationFailed', document: null });

    void state.retry('chunked');

    expect(ask).not.toHaveBeenCalled();
    expect(http.expectOne('/api/transcripts/abc/retry').request.body).toEqual({ mode: 'chunked' });
  });
});

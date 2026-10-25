import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ConfirmationService, MessageService } from 'primeng/api';
import { detail } from '../../testing/fixtures';
import { TranscriptState } from './transcript-state';

const DOC_URL = '/api/transcripts/abc/document';

describe('TranscriptState resilience', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), ConfirmationService, MessageService],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => vi.useRealTimers());

  function pageScopedState() {
    const injector = createEnvironmentInjector([TranscriptState], TestBed.inject(EnvironmentInjector));
    return { injector, state: injector.get(TranscriptState) };
  }

  it('sends pending edits right away when the page is left', () => {
    const { injector, state } = pageScopedState();
    state.load(detail());
    state.setBlockText('b00001', 'Son düzeltme');

    injector.destroy();

    expect(http.expectOne(DOC_URL).request.body.blocks).toEqual([{ id: 'b00001', speakerKey: 'S1', text: 'Son düzeltme' }]);
  });

  it('flushNow saves immediately without waiting for the debounce', async () => {
    const { state } = pageScopedState();
    state.load(detail());
    state.setBlockText('b00001', 'x');

    const done = state.flushNow();
    http.expectOne(DOC_URL).flush(null);
    await done;

    expect(state.saveState()).toBe('saved');
  });

  it('keeps polling after a failed request while the job is still running', async () => {
    const { state } = pageScopedState();
    state.load({ ...detail(), status: 'transcribing', document: null });

    void state.refresh();
    http.expectOne('/api/transcripts/abc').flush(null, { status: 500, statusText: 'Server Error' });
    await vi.advanceTimersByTimeAsync(0);
    expect(state.connectionLost()).toBe(true);

    await vi.advanceTimersByTimeAsync(2000);
    http.expectOne('/api/transcripts/abc').flush({ ...detail(), status: 'ready' });
    await vi.advanceTimersByTimeAsync(0);
    expect(state.connectionLost()).toBe(false);
    expect(state.detail()?.status).toBe('ready');
  });

  it('tells the user when a save hits a regenerating transcript', async () => {
    const toast = vi.spyOn(TestBed.inject(MessageService), 'add');
    const { state } = pageScopedState();
    state.load(detail());
    state.setBlockText('b00001', 'x');
    vi.advanceTimersByTime(800);
    http.expectOne(DOC_URL).flush(null, { status: 409, statusText: 'Conflict' });
    await vi.advanceTimersByTimeAsync(0);

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ detail: 'Döküm yeniden oluşturuluyor; düzenlemeler kaydedilmedi.' }));
  });
});

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { summary } from '../../testing/fixtures';
import { HistoryList } from './history-list';

describe('HistoryList', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), MessageService, ConfirmationService],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => vi.useRealTimers());

  it('polls every 2s only while a job is in progress', async () => {
    vi.useFakeTimers();
    // Resource reloads start their request a microtask later, so time moves forward asynchronously.
    const advance = async (ms: number) => {
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(ms);
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(0);
    };

    TestBed.createComponent(HistoryList);
    await advance(0);
    http.expectOne('/api/transcripts').flush([summary('transcribing')]);

    await advance(1999);
    http.expectNone('/api/transcripts');
    await advance(1);
    http.expectOne('/api/transcripts').flush([summary('ready')]);

    await advance(4000);
    http.expectNone('/api/transcripts');
  });

  it('retries the list after a failed request', async () => {
    vi.useFakeTimers();
    TestBed.createComponent(HistoryList);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne('/api/transcripts').flush(null, { status: 500, statusText: 'Server Error' });
    TestBed.tick();

    await vi.advanceTimersByTimeAsync(5000);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne('/api/transcripts').flush([]);
  });

  it('shows empty state text when list is empty', async () => {
    const fixture = TestBed.createComponent(HistoryList);
    TestBed.tick();
    http.expectOne('/api/transcripts').flush([]);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Henüz döküm yok. İlk kaydını yukarı bırak.');
  });

  it('shows status label and part progress while transcribing', async () => {
    const fixture = TestBed.createComponent(HistoryList);
    TestBed.tick();
    http.expectOne('/api/transcripts').flush([summary('transcribing', { partsTotal: 3, partsDone: 1 })]);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Yazıya dökülüyor');
    expect(fixture.nativeElement.textContent).toContain('1/3');
  });
});

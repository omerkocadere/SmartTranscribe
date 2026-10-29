import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranscriptDetail } from '@core/api/models';
import { ListReturn } from '@features/recordings/list-return';
import { ConfirmationService, MessageService } from 'primeng/api';
import { detail } from '../../testing/fixtures';
import { TranscriptPage } from './transcript.page';

describe('TranscriptPage', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), MessageService, ConfirmationService],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  async function open(d: TranscriptDetail) {
    const fixture = TestBed.createComponent(TranscriptPage);
    fixture.componentRef.setInput('id', 'abc');
    fixture.detectChanges();
    http.expectOne('/api/transcripts/abc').flush(d);
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    http.expectOne('/api/organizer').flush({ colors: [], tags: [] });
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el };
  }

  /** The first link of the page: the way back to the list. */
  const backLink = (el: HTMLElement) => el.querySelector<HTMLAnchorElement>('a')!;

  it('leads back to the list page it was opened from, with its filters, and says so', async () => {
    TestBed.inject(ListReturn).remember('/kayitlar?renk=onemli&sayfa=2');
    const { el } = await open(detail());
    expect(backLink(el).getAttribute('href')).toBe('/kayitlar?renk=onemli&sayfa=2');
    expect(backLink(el).textContent!.trim()).toBe('Kayıtlar');
  });

  it('leads back to the home page list, with its filters, and says so', async () => {
    TestBed.inject(ListReturn).remember('/?etiket=yok');
    const { el } = await open(detail());
    expect(backLink(el).getAttribute('href')).toBe('/?etiket=yok');
    expect(backLink(el).textContent!.trim()).toBe('Ana sayfa');
  });

  it('shows the recording its id names with the recording view', async () => {
    const { el } = await open(detail());
    expect(el.querySelector('app-transcript-view h1')!.textContent).toContain(detail().name);
  });

  it('shows the way back and a skeleton of the page while the recording is on its way', async () => {
    const fixture = TestBed.createComponent(TranscriptPage);
    fixture.componentRef.setInput('id', 'abc');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(backLink(el).textContent!.trim()).toBe('Ana sayfa');
    expect(el.querySelector('app-transcript-view app-transcript-skeleton')).not.toBeNull();
    // The page's own title is part of the skeleton, since the page (unlike the drawer) has no other.
    expect(el.querySelectorAll('app-transcript-skeleton > div:first-child > p-skeleton').length).toBe(1);
    expect(el.textContent).not.toContain('Döküm bulunamadı');

    http.expectOne('/api/transcripts/abc').flush(detail());
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    http.expectOne('/api/organizer').flush({ colors: [], tags: [] });
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(el.querySelector('app-transcript-skeleton')).toBeNull();
    expect(el.querySelector('app-transcript-view h1')).not.toBeNull();
  });

  it('leads back to the home page when no list was opened', async () => {
    const { el } = await open(detail());
    expect(backLink(el).getAttribute('href')).toBe('/');
    expect(backLink(el).textContent!.trim()).toBe('Ana sayfa');
  });
});

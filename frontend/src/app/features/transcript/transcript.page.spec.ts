import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranscriptDetail } from '@core/api/models';
import { ConfirmationService, MessageService } from 'primeng/api';
import { detail } from '../../testing/fixtures';
import { TranscriptPage } from './transcript.page';

const PUT = '/api/transcripts/abc/organization';

describe('TranscriptPage organization', () => {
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
    const note = () => el.querySelector<HTMLTextAreaElement>('textarea[aria-label="Not"]')!;
    return { fixture, el, note };
  }

  function type(note: HTMLTextAreaElement, text: string) {
    note.value = text;
    note.dispatchEvent(new Event('input'));
  }

  it('shows the note, color and tags while the transcript is still being made', async () => {
    const { note, el } = await open({ ...detail(), status: 'transcribing', document: null, note: 'Önceki not' });

    expect(note().value).toBe('Önceki not');
    expect(note().disabled).toBe(false);
    expect(el.querySelector('p-select')).not.toBeNull();
    expect(el.querySelector('p-multiselect')).not.toBeNull();
  });

  it('the 2 s poll never overwrites a note being typed', async () => {
    const { note, fixture } = await open({ ...detail(), status: 'transcribing', document: null, note: '' });

    type(note(), 'yazıyorum');
    await vi.advanceTimersByTimeAsync(2000);
    http.expectOne('/api/transcripts/abc').flush({ ...detail(), status: 'transcribing', document: null, note: 'sunucudaki' });
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    expect(note().value).toBe('yazıyorum');
    await vi.advanceTimersByTimeAsync(800);
    expect(http.expectOne(PUT).request.body.note).toBe('yazıyorum');
  });

  it('warns before the tab closes while the note is not saved yet', async () => {
    const { note } = await open(detail());
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);

    type(note(), 'kaydedilmedi');
    expect(leave()).toBe(true);

    await vi.advanceTimersByTimeAsync(800);
    http.expectOne(PUT).flush(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(leave()).toBe(false);
  });

  it('an export saves the note first', async () => {
    const { note, el } = await open(detail());
    type(note(), 'dışa aktarmadan önce');

    const link = el.querySelector<HTMLAnchorElement>('nav[aria-label="Dışa aktar"] a')!;
    const click = new MouseEvent('click', { cancelable: true, bubbles: true });
    link.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    // The page navigates to the file once the save is through; here it is left pending.
    expect(http.expectOne(PUT).request.body.note).toBe('dışa aktarmadan önce');
  });
});

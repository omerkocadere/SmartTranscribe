import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { TranscriptDetail } from '@core/api/models';
import { ConfirmationService, MessageService } from 'primeng/api';
import { detail } from '../../testing/fixtures';
import { TranscriptView } from './transcript-view';
import { TranscriptState } from './transcript-state';

const PUT = '/api/transcripts/abc/organization';

/** The view inside a box that scrolls by itself, the way the drawer holds it. */
@Component({
  imports: [TranscriptView],
  template: '<div data-scroller style="overflow-y: auto; height: 400px"><app-transcript-view id="abc" /></div>',
})
class InScroller {}

describe('TranscriptView', () => {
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
    const fixture = TestBed.createComponent(TranscriptView);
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
    /** An empty note is only a "+ Not ekle" button until it is clicked. */
    const openNote = async () => {
      [...el.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent!.trim() === '+ Not ekle')?.click();
      fixture.detectChanges();
      // ngModel writes the field's first value in a microtask; typing before that would be overwritten.
      await vi.advanceTimersByTimeAsync(0);
      return note();
    };
    return { fixture, el, note, openNote };
  }

  function type(note: HTMLTextAreaElement, text: string) {
    note.value = text;
    note.dispatchEvent(new Event('input'));
  }

  it('shows the note, color and tags while the transcript is still being made', async () => {
    const { note, el, fixture } = await open({ ...detail(), status: 'transcribing', document: null, note: 'Önceki not' });

    expect(el.querySelector('[data-note-text]')!.textContent).toBe('Önceki not');
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent!.trim() === 'Düzenle')!.click();
    fixture.detectChanges();
    // ngModel writes the field's first value in a microtask.
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(note().value).toBe('Önceki not');
    expect(note().disabled).toBe(false);
    expect(el.querySelector('p-select')).not.toBeNull();
    expect(el.querySelector('p-multiselect')).not.toBeNull();
  });

  it('the 2 s poll never overwrites a note being typed', async () => {
    const { note, openNote, fixture } = await open({ ...detail(), status: 'transcribing', document: null, note: '' });

    type(await openNote(), 'yazıyorum');
    await vi.advanceTimersByTimeAsync(2000);
    http.expectOne('/api/transcripts/abc').flush({ ...detail(), status: 'transcribing', document: null, note: 'sunucudaki' });
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    expect(note().value).toBe('yazıyorum');
    await vi.advanceTimersByTimeAsync(800);
    expect(http.expectOne(PUT).request.body.note).toBe('yazıyorum');
  });

  it('warns before the tab closes while the note is not saved yet', async () => {
    const { openNote } = await open(detail());
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);

    type(await openNote(), 'kaydedilmedi');
    expect(leave()).toBe(true);

    await vi.advanceTimersByTimeAsync(800);
    http.expectOne(PUT).flush(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(leave()).toBe(false);
  });

  it('an export saves the note first', async () => {
    const { openNote, el } = await open(detail());
    type(await openNote(), 'dışa aktarmadan önce');

    const link = el.querySelector<HTMLAnchorElement>('nav[aria-label="Dışa aktar"] a')!;
    const click = new MouseEvent('click', { cancelable: true, bubbles: true });
    link.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    // The page navigates to the file once the save is through; here it is left pending.
    expect(http.expectOne(PUT).request.body.note).toBe('dışa aktarmadan önce');
  });

  it('sets the big title in a line taller than the font, so the dots of Ü, İ and Ö are not cut off by its truncation', async () => {
    const { el } = await open(detail({ name: 'Ünal Bey' }));
    const title = el.querySelector('header h1')!;
    expect(title.classList).toContain('truncate');
    expect(title.classList).toContain('leading-tight');
  });

  it('sticks the audio bar to the top of its scroll area, at a distance a screen can set (the drawer sets none)', async () => {
    const { el } = await open(detail());
    const bar = el.querySelector('app-audio-bar')!;
    expect(bar.classList).toContain('sticky');
    expect(bar.classList).toContain('top-[var(--view-sticky-top,0.75rem)]');
  });

  it('gives each fact of the recording its own item, with no leading dot, so a narrow line breaks between facts', async () => {
    const { el } = await open(detail({ durationSeconds: 334.4, estimatedCostUsd: 0.0093 }));

    const facts = [...el.querySelectorAll('header h1 + p > span')].map((s) => s.textContent!.trim());
    expect(facts).toEqual(['22.10.2026 11:06', '00:05:34', 'tahmini ~$0.0093', 'kişi ayrımı açık', 'temiz metin']);
    facts.forEach((f) => expect(f.startsWith('·')).toBe(false));
  });

  describe('while it loads', () => {
    function start() {
      const fixture = TestBed.createComponent(TranscriptView);
      fixture.componentRef.setInput('id', 'abc');
      fixture.detectChanges();
      return { fixture, el: fixture.nativeElement as HTMLElement, request: http.expectOne('/api/transcripts/abc') };
    }
    const skeleton = (el: HTMLElement) => el.querySelector('app-transcript-skeleton');

    it('shows a skeleton shaped like the page, not the "not found" words, until the recording arrives, then the recording', async () => {
      const { fixture, el, request } = start();

      const placeholder = skeleton(el)!;
      expect(placeholder.getAttribute('aria-hidden')).toBe('true');
      // The title and its facts, the audio bar, the conversation, the card beside it.
      expect(placeholder.querySelectorAll('p-skeleton').length).toBeGreaterThan(15);
      expect(placeholder.querySelector('.grid')).not.toBeNull();
      expect(el.textContent).not.toContain('Döküm bulunamadı');
      // The page is not left without a heading meanwhile: a hidden one, until the recording's name is there.
      expect(el.querySelector('h1')!.classList).toContain('sr-only');
      expect(el.querySelector('h1')!.textContent).toBe('Döküm');
      expect(el.getAttribute('aria-busy')).toBe('true');
      expect(el.querySelector('[data-load-status]')!.getAttribute('aria-live')).toBe('polite');
      expect(el.querySelector('[data-load-status]')!.textContent).toBe('Döküm yükleniyor…');

      request.flush(detail({ name: 'Toplantı' }));
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      http.expectOne('/api/organizer').flush({ colors: [], tags: [] });
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      expect(skeleton(el)).toBeNull();
      expect(el.querySelectorAll('h1').length).toBe(1);
      expect(el.querySelector('h1')!.textContent).toContain('Toplantı');
      expect(el.getAttribute('aria-busy')).toBeNull();
      expect(el.querySelector('[data-load-status]')!.textContent).toBe('');
    });

    it('says the recording was not found only after the load failed, and drops the skeleton then', async () => {
      const { fixture, el, request } = start();
      expect(el.textContent).not.toContain('Döküm bulunamadı');

      request.flush(null, { status: 404, statusText: 'Not Found' });
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      expect(el.textContent).toContain('Döküm bulunamadı');
      expect(skeleton(el)).toBeNull();
      expect(el.getAttribute('aria-busy')).toBeNull();
      expect(el.querySelector('h1')!.classList).toContain('sr-only');
    });

    it('has no heading of its own while loading where something else names the recording', async () => {
      const fixture = TestBed.createComponent(TranscriptView);
      fixture.componentRef.setInput('id', 'abc');
      fixture.componentRef.setInput('showTitle', false);
      fixture.detectChanges();
      http.expectOne('/api/transcripts/abc');

      expect((fixture.nativeElement as HTMLElement).querySelector('h1')).toBeNull();
    });

    it('does not shimmer when the system asks for less motion', () => {
      vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {} }));
      try {
        const { el } = start();
        expect(el.querySelector('app-transcript-skeleton p-skeleton')!.classList).toContain('p-skeleton-animation-none');
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe('its title', () => {
    it('is the recording name as the page heading, with the facts under it', async () => {
      const { el } = await open(detail({ name: 'Toplantı' }));
      expect(el.querySelector('h1')!.textContent).toContain('Toplantı');
      expect(el.querySelector('[data-meta]')!.classList).toContain('mt-2');
    });

    it('can be left out where something else says the name, keeping the facts', async () => {
      const fixture = TestBed.createComponent(TranscriptView);
      fixture.componentRef.setInput('id', 'abc');
      fixture.componentRef.setInput('showTitle', false);
      fixture.detectChanges();
      http.expectOne('/api/transcripts/abc').flush(detail({ name: 'Toplantı' }));
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      http.expectOne('/api/organizer').flush({ colors: [], tags: [] });
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;

      expect(el.querySelector('h1')).toBeNull();
      expect(el.textContent).not.toContain('Toplantı');
      expect(el.querySelector('[data-meta]')!.textContent).toContain('22.10.2026');
      expect(el.querySelector('[data-meta]')!.classList).not.toContain('mt-2');
    });
  });

  describe('where the organize card sits', () => {
    const cards = (el: HTMLElement) => el.querySelectorAll('app-organize-panel');
    const follows = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

    it('is the first thing in the side column of a ready transcript, above the speakers, and nowhere else', async () => {
      const { el } = await open(detail());
      const aside = el.querySelector('aside')!;

      expect(cards(el).length).toBe(1);
      expect(aside.contains(cards(el)[0])).toBe(true);
      expect(follows(cards(el)[0], aside.querySelector('app-speaker-panel')!)).toBe(true);
      expect(follows(el.querySelector('header')!, cards(el)[0])).toBe(true);
      expect(follows(cards(el)[0], el.querySelector('article')!)).toBe(false);
    });

    it('does not start the page: nothing between the header and the transcript text is wide', async () => {
      const { el } = await open(detail());

      expect(el.querySelector('header + app-organize-panel')).toBeNull();
      expect(el.querySelector('header + app-status-panel')).not.toBeNull();
    });

    it.each(['queued', 'transcribing'] as const)('sits under the status panel, narrow, while the job is %s', async (status) => {
      const { el } = await open({ ...detail(), status, document: null });

      expect(cards(el).length).toBe(1);
      expect(el.querySelector('aside')).toBeNull();
      expect(follows(el.querySelector('app-status-panel')!, cards(el)[0])).toBe(true);
      expect(cards(el)[0].classList).toContain('max-w-sm');
    });

    it('sits under the status panel when the job failed', async () => {
      const { el } = await open({ ...detail(), status: 'failed', failureKind: 'transient', errorMessage: 'Azure yanıt vermiyor.', document: null });

      expect(cards(el).length).toBe(1);
      expect(follows(el.querySelector('app-status-panel')!, cards(el)[0])).toBe(true);
    });

    it('sits under the status panel, narrow, when a ready transcript has no speech and so no side column', async () => {
      const base = detail();
      const { el } = await open({ ...base, document: { ...base.document!, blocks: [] } });

      expect(el.querySelector('aside')).toBeNull();
      expect(cards(el).length).toBe(1);
      expect(cards(el)[0].classList).toContain('max-w-sm');
    });
  });

  describe('warnings', () => {
    const CHUNKED = '30 dakikalık parçalarla tekrar dene';
    const NO_DIARIZATION = 'Kişi ayrımı olmadan tekrar dene';
    const single = (durationSeconds: number | null) => {
      const base = detail({ durationSeconds });
      return { ...base, document: { ...base.document!, warnings: [{ code: 'singleSpeaker' as const, message: 'Tek konuşmacı bulundu.' }] } };
    };
    const labels = (el: HTMLElement) => [...el.querySelectorAll('p-message button')].map(b => b.textContent!.trim());

    it('appear at once: no enter or leave animation on any message', async () => {
      const { el } = await open(single(3600));

      const messages = el.querySelectorAll('p-message');
      expect(messages.length).toBe(1);
      // PrimeNG 22 animates a message with CSS classes on its host (motionOptions is not read there), so the
      // animation is switched off with Tailwind's important utility, which also beats PrimeNG's CSS layer.
      messages.forEach(m => expect(m.classList).toContain('animate-none!'));
    });

    it('the conflict notice appears at once too', async () => {
      const { el, fixture } = await open(detail());
      const state = fixture.debugElement.injector.get(TranscriptState);
      state.saveState.set('conflict');
      fixture.detectChanges();

      const message = el.querySelector('p-message')!;
      expect(message.textContent).toContain('Döküm yeniden oluşturuluyor');
      expect(message.classList).toContain('animate-none!');
    });

    it('offer the 30-minute retry only for a recording longer than 30 minutes', async () => {
      expect(labels((await open(single(1801))).el)).toEqual([CHUNKED, NO_DIARIZATION]);
    });

    it.each([1800, 334.4, null])('leave the 30-minute retry out for %s seconds', async (seconds) => {
      const { el } = await open(single(seconds));
      expect(labels(el)).toEqual([NO_DIARIZATION]);
      expect(el.querySelector('p-message')!.textContent).not.toContain('30 dakikalık');
    });

    it('explain each option in one line and tie the explanation to the button', async () => {
      const { el } = await open(single(3600));
      const [chunked, plain] = [...el.querySelectorAll('p-message button')];

      expect(el.querySelector('#' + chunked.getAttribute('aria-describedby'))!.textContent!.trim()).toBe(
        'Kaydı 30 dakikalık parçalara bölüp kişi ayrımıyla yeniden döker. Uzun kayıtlarda kişi ayrımı başarısız olduğunda işe yarar.',
      );
      expect(el.querySelector('#' + plain.getAttribute('aria-describedby'))!.textContent!.trim()).toBe(
        'Kişileri ayırmadan yeniden döker; metin tek konuşmacı olarak gelir.',
      );
    });
  });

  describe('as a part of any screen', () => {
    it('loads the recording its id input names', async () => {
      const fixture = TestBed.createComponent(TranscriptView);
      fixture.componentRef.setInput('id', 'xyz');
      fixture.detectChanges();
      http.expectOne('/api/transcripts/xyz').flush(detail({ id: 'xyz', name: 'Başka kayıt' }));
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      http.expectOne('/api/organizer').flush({ colors: [], tags: [] });
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('h1')!.textContent).toContain('Başka kayıt');
      expect(el.querySelectorAll('app-block-item').length).toBe(2);
      expect(el.querySelector('app-audio-bar')).not.toBeNull();
      // No way back of its own: the page or the drawer around it has that.
      expect(el.querySelector('a[href="/"]')).toBeNull();
    });

    it('stops polling a running job once it is destroyed', async () => {
      const { fixture } = await open({ ...detail(), status: 'transcribing', document: null });

      fixture.destroy();
      await vi.advanceTimersByTimeAsync(10_000);

      http.expectNone('/api/transcripts/abc');
    });

    it('saves a block edit and a note still waiting for the debounce when it is destroyed', async () => {
      const { fixture, openNote } = await open(detail());
      type(await openNote(), 'son not');
      fixture.debugElement.injector.get(TranscriptState).setBlockText('b00001', 'Son düzeltme');

      fixture.destroy();

      expect(http.expectOne('/api/transcripts/abc/document').request.body.blocks).toEqual([
        { id: 'b00001', speakerKey: 'S1', text: 'Son düzeltme' },
      ]);
      expect(http.expectOne(PUT).request.body.note).toBe('son not');
    });

    describe('following the spoken block', () => {
      let scrollIntoView: ReturnType<typeof vi.fn>;
      beforeEach(() => {
        scrollIntoView = vi.fn();
        Element.prototype.scrollIntoView = scrollIntoView as unknown as Element['scrollIntoView'];
      });
      afterEach(() => delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView);

      async function inScroller() {
        const fixture = TestBed.createComponent(InScroller);
        fixture.detectChanges();
        http.expectOne('/api/transcripts/abc').flush(detail());
        await vi.advanceTimersByTimeAsync(0);
        fixture.detectChanges();
        http.expectOne('/api/organizer').flush({ colors: [], tags: [] });
        await vi.advanceTimersByTimeAsync(0);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const rect = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top }) as DOMRect;
        // The scroll area sits low on the screen: what counts is its own top and bottom, not the window's.
        el.querySelector<HTMLElement>('[data-scroller]')!.getBoundingClientRect = () => rect(500, 900);
        const block = el.querySelector<HTMLElement>('[data-block-id="b00002"]')!;
        const state = fixture.debugElement.query(By.directive(TranscriptView)).injector.get(TranscriptState);
        const play = async (top: number) => {
          block.getBoundingClientRect = () => rect(top, top + 50);
          state.setCurrentTime(3000);
          fixture.detectChanges();
          await vi.advanceTimersByTimeAsync(0);
        };
        return { play };
      }

      it('leaves a block that is already visible in its scroll area where it is', async () => {
        const { play } = await inScroller();
        // Under the window's 768 px bottom, but well inside the scroll area.
        await play(740);
        expect(scrollIntoView).not.toHaveBeenCalled();
      });

      it('scrolls a block below its scroll area into view', async () => {
        const { play } = await inScroller();
        await play(950);
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
      });
    });
  });
});

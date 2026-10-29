import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { By } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { OrganizerCatalog, TranscriptSummary } from '@core/api/models';
import { TONES } from '@core/organizer/tones';
import { UndoService } from '@core/organizer/undo';
import { UndoToast } from '@core/organizer/undo-toast';
import { ConfirmationService, MessageService } from 'primeng/api';
import { summary } from '../../testing/fixtures';
import { HistoryList } from './history-list';

const CATALOG: OrganizerCatalog = {
  colors: [
    { id: 'onemli', name: 'Önemli', tone: 'red' },
    { id: 'yapilacak', name: 'Yapılacak', tone: 'yellow' },
    { id: 'yapildi', name: 'Yapıldı', tone: 'green' },
  ],
  tags: [{ id: 'unal', name: 'Ünal Bey' }],
};

/** The list plus the toast it feeds, the way the home page puts them together. */
@Component({ imports: [HistoryList, UndoToast], template: '<app-history-list /><app-undo-toast />' })
class Host {}

describe('HistoryList', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '', component: Host }]),
        MessageService,
        ConfirmationService,
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(UndoService).dismiss();
    http.verify();
  });

  /** The list asks for the color/tag catalog when it opens; every test has to answer it. */
  const flushCatalog = (catalog: OrganizerCatalog = CATALOG) => http.expectOne('/api/organizer').flush(catalog);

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
    flushCatalog();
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
    flushCatalog();
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne('/api/transcripts').flush(null, { status: 500, statusText: 'Server Error' });
    TestBed.tick();

    await vi.advanceTimersByTimeAsync(5000);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne('/api/transcripts').flush([]);
  });

  it('takes its undo offer away when it is destroyed, so it cannot come back on another visit', async () => {
    const undo = TestBed.inject(UndoService);
    const fixture = TestBed.createComponent(HistoryList);
    flushCatalog();
    TestBed.tick();
    http.expectOne('/api/transcripts').flush([]);
    await fixture.whenStable();

    undo.offer('1 kayıtta renk kaldırıldı', async () => undefined);
    fixture.destroy();

    expect(undo.current()).toBeNull();
  });

  it('shows empty state text when list is empty', async () => {
    const fixture = TestBed.createComponent(HistoryList);
    flushCatalog();
    TestBed.tick();
    http.expectOne('/api/transcripts').flush([]);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Henüz döküm yok. İlk kaydını yukarı bırak.');
  });

  it('shows status label and part progress while transcribing', async () => {
    const fixture = TestBed.createComponent(HistoryList);
    flushCatalog();
    TestBed.tick();
    http.expectOne('/api/transcripts').flush([summary('transcribing', { partsTotal: 3, partsDone: 1 })]);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Yazıya dökülüyor');
    expect(fixture.nativeElement.textContent).toContain('1/3');
  });

  describe('organizing', () => {
    // 1 Önemli + Ünal Bey with a note, 2 no color and no note, 3 Yapılacak. Newest first: 1, 2, 3.
    const RECORDS: TranscriptSummary[] = [
      summary('ready', { id: '1', name: 'Ünal Bey 01', createdAt: '2026-10-20T10:00:00+03:00', colorId: 'onemli', tagIds: ['unal'], note: 'Teklifi gönder' }),
      summary('ready', { id: '2', name: 'Toplantı', createdAt: '2026-10-19T10:00:00+03:00' }),
      summary('ready', { id: '3', name: 'Telefon', createdAt: '2026-10-18T10:00:00+03:00', colorId: 'yapilacak' }),
    ];

    async function open(url: string, items = RECORDS, catalog = CATALOG) {
      const harness = await RouterTestingHarness.create(url);
      http.expectOne('/api/transcripts').flush(items);
      http.expectOne('/api/organizer').flush(catalog);
      await harness.fixture.whenStable();
      const el = harness.routeNativeElement as HTMLElement;
      const rows = () => Array.from(el.querySelectorAll('li'));
      const rowNames = () => rows().map((r) => r.querySelector('a span.truncate')!.textContent!.trim());
      const button = (label: string) => Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.trim() === label);
      const chip = (name: string) => Array.from(el.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')).find((b) => b.textContent!.trim().startsWith(name))!;
      return { harness, el, rows, rowNames, button, chip, router: TestBed.inject(Router) };
    }

    it('shows only the recordings of the color in the URL, and how many of them', async () => {
      const { el, rowNames } = await open('/?renk=onemli');
      expect(rowNames()).toEqual(['Ünal Bey 01']);
      expect(el.textContent).toContain('3 kayıttan 1 tanesi gösteriliyor');
    });

    it('clears the filter from the URL and brings every recording back', async () => {
      const { harness, router, button, rowNames, el } = await open('/?renk=onemli&sira=eski');

      button('Filtreleri temizle')!.click();
      await harness.fixture.whenStable();

      expect(router.url).toBe('/?sira=eski');
      expect(rowNames()).toEqual(['Telefon', 'Toplantı', 'Ünal Bey 01']);
      expect(el.textContent).not.toContain('tanesi gösteriliyor');
    });

    it('writes a clicked chip to the URL and narrows the list', async () => {
      const { harness, router, chip, rowNames } = await open('/');

      chip('Yapılacak').click();
      await harness.fixture.whenStable();

      expect(router.url).toBe('/?renk=yapilacak');
      expect(rowNames()).toEqual(['Telefon']);
      expect(chip('Yapılacak').getAttribute('aria-pressed')).toBe('true');
    });

    it('replaces the history entry instead of adding one per filter change', async () => {
      const { harness, chip, router } = await open('/');
      const navigate = vi.spyOn(router, 'navigate');

      chip('Önemli').click();
      await harness.fixture.whenStable();

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate.mock.calls[0][1]).toMatchObject({ replaceUrl: true });
    });

    it('still requests the whole list, filtering and sorting happen on the client', async () => {
      await RouterTestingHarness.create('/?renk=onemli&etiket=unal&q=ünal&sira=isim');
      const list = http.expectOne('/api/transcripts');
      expect(list.request.urlWithParams).toBe('/api/transcripts');
      list.flush([]);
      flushCatalog();
    });

    it('sorts by the URL', async () => {
      const { rowNames } = await open('/?sira=eski');
      expect(rowNames()).toEqual(['Telefon', 'Toplantı', 'Ünal Bey 01']);
    });

    it('shows the color of a recording as text and as a stripe of its tone', async () => {
      const { rows } = await open('/');
      const [first, second] = rows();

      expect(first.textContent).toContain('Önemli');
      expect(second.textContent).not.toContain('Önemli');

      const stripe = first.querySelector<HTMLElement>('[data-color-line]')!;
      const probe = document.createElement('i');
      probe.style.backgroundColor = TONES.red.hex;
      expect(stripe.style.backgroundColor).toBe(probe.style.backgroundColor);
      expect(second.querySelector('[data-color-line]')).toBeNull();
    });

    it('offers the note button only on recordings that have a note', async () => {
      const { rows } = await open('/');
      const [withNote, withoutNote] = rows();
      expect(withNote.querySelector('button[aria-label="Not"]')).not.toBeNull();
      expect(withoutNote.querySelector('button[aria-label="Not"]')).toBeNull();
    });

    it('says so when the filter matches nothing, and clears it from there', async () => {
      const { harness, router, el, button, rowNames } = await open('/?renk=onemli&etiket=unal&q=telefon');
      expect(rowNames()).toEqual([]);
      expect(el.textContent).toContain('Bu filtreyle kayıt yok');
      // The summary line would repeat the same button; only one is shown.
      expect(Array.from(el.querySelectorAll('button')).filter((b) => b.textContent!.trim() === 'Filtreleri temizle')).toHaveLength(1);

      button('Filtreleri temizle')!.click();
      await harness.fixture.whenStable();

      expect(router.url).toBe('/');
      expect(rowNames()).toEqual(['Ünal Bey 01', 'Toplantı', 'Telefon']);
      expect(el.textContent).not.toContain('Bu filtreyle kayıt yok');
    });

    it('keeps the filter bar when the filter matches nothing', async () => {
      const { chip } = await open('/?q=yok-böyle-bir-şey');
      expect(chip('Önemli')).toBeDefined();
    });

    it('ignores a color that no longer exists: nothing is filtered and no summary line is shown', async () => {
      const { el, rowNames } = await open('/?renk=silinmis');
      expect(rowNames()).toEqual(['Ünal Bey 01', 'Toplantı', 'Telefon']);
      expect(el.textContent).not.toContain('tanesi gösteriliyor');
      expect(el.textContent).not.toContain('Filtreleri temizle');
    });

    describe('quick color', () => {
      const BULK = '/api/transcripts/organization/bulk';
      const bulkBody = (colorId: string | null, ids: string[]) => ({ ids, setColor: true, colorId, addTagIds: [], removeTagIds: [] });
      type Setter = { setColor(ids: string[], colorId: string | null): Promise<void> };

      /** Opens the list, clicks a row's stripe and picks a menu entry; the POST is left for the test to answer. */
      async function pick(label: string, rowName: string, items = RECORDS) {
        const page = await open('/', items);
        const row = page.rows().find((r) => r.textContent!.includes(rowName))!;
        row.querySelector<HTMLButtonElement>('button[aria-label^="Rengi değiştir"]')!.click();
        await page.harness.fixture.whenStable();
        const entry = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menu"] button')).find((b) => b.textContent!.trim() === label)!;
        entry.click();
        await page.harness.fixture.whenStable();
        return page;
      }

      /** After a change the list asks for the recordings again. */
      const flushReload = async (page: { harness: RouterTestingHarness }, items: TranscriptSummary[] = RECORDS) => {
        await vi.waitFor(() => http.expectOne('/api/transcripts').flush(items));
        await page.harness.fixture.whenStable();
      };

      const toastText = (el: HTMLElement) => el.querySelector('[aria-live="polite"]')!.textContent!.replace(/\s+/g, ' ');

      it('labels each stripe button with the color of its recording, or says there is none', async () => {
        const { rows } = await open('/');
        const labels = rows().map((r) => r.querySelector('button[aria-label^="Rengi değiştir"]')!.getAttribute('aria-label'));
        expect(labels).toEqual(['Rengi değiştir: Önemli', 'Rengi değiştir: Renk yok', 'Rengi değiştir: Yapılacak']);
      });

      it('keeps the stripe button outside the link to the recording', async () => {
        const { rows } = await open('/');
        const button = rows()[0].querySelector('button[aria-label^="Rengi değiştir"]')!;
        expect(button.closest('a')).toBeNull();
      });

      it('sets the picked color with one request, and offers to undo it', async () => {
        const page = await pick('Yapıldı', 'Telefon');

        const req = http.expectOne(BULK);
        expect(req.request.method).toBe('POST');
        expect(req.request.body).toEqual(bulkBody('yapildi', ['3']));
        req.flush({ updated: ['3'], notFound: [], failed: [] });
        await flushReload(page);

        expect(toastText(page.el)).toContain('1 kayıtta renk ‘Yapıldı’ oldu');
        expect(page.button('Geri al')).toBeDefined();
      });

      it('undo sends the previous color back and reloads the list', async () => {
        const page = await pick('Yapıldı', 'Telefon');
        http.expectOne(BULK).flush({ updated: ['3'], notFound: [], failed: [] });
        await flushReload(page);

        page.button('Geri al')!.click();
        await page.harness.fixture.whenStable();

        const req = http.expectOne(BULK);
        expect(req.request.body).toEqual(bulkBody('yapilacak', ['3']));
        req.flush({ updated: ['3'], notFound: [], failed: [] });
        await flushReload(page);
        expect(page.button('Geri al')).toBeUndefined();
      });

      it('removes a color with "Rengi kaldır", and undo puts it back', async () => {
        const page = await pick('Rengi kaldır', 'Ünal Bey 01');
        const req = http.expectOne(BULK);
        expect(req.request.body).toEqual(bulkBody(null, ['1']));
        req.flush({ updated: ['1'], notFound: [], failed: [] });
        await flushReload(page);
        expect(toastText(page.el)).toContain('1 kayıtta renk kaldırıldı');

        page.button('Geri al')!.click();
        await page.harness.fixture.whenStable();
        const restore = http.expectOne(BULK);
        expect(restore.request.body).toEqual(bulkBody('onemli', ['1']));
        restore.flush({ updated: ['1'], notFound: [], failed: [] });
        await flushReload(page);
      });

      it('sends nothing when the recording already has the picked color', async () => {
        await pick('Yapılacak', 'Telefon');
        http.expectNone(BULK);
      });

      it('undo sends one request per previous color, and none for what did not change', async () => {
        const page = await open('/');
        const list = page.harness.fixture.debugElement.query(By.directive(HistoryList)).componentInstance as Setter;

        // 1 was Önemli, 2 had none, 3 was Yapılacak and already is: it is left out; "gone" is not in the list.
        const done = list.setColor(['1', '2', '3', 'gone'], 'yapilacak');
        const req = http.expectOne(BULK);
        expect(req.request.body).toEqual(bulkBody('yapilacak', ['1', '2']));
        req.flush({ updated: ['1', '2'], notFound: [], failed: [] });
        await done;
        await flushReload(page);
        expect(toastText(page.el)).toContain('2 kayıtta renk ‘Yapılacak’ oldu');

        page.button('Geri al')!.click();
        await page.harness.fixture.whenStable();
        const requests = http.match(BULK);
        expect(requests.map((r) => r.request.body)).toEqual([bulkBody('onemli', ['1']), bulkBody(null, ['2'])]);
        requests.forEach((r) => r.flush({ updated: [], notFound: [], failed: [] }));
        await flushReload(page);
      });

      it('restores a color that was already deleted as "no color", which is how it was shown', async () => {
        const stale = [summary('ready', { id: '9', name: 'Eski', colorId: 'silinmis' })];
        const page = await pick('Önemli', 'Eski', stale);
        http.expectOne(BULK).flush({ updated: ['9'], notFound: [], failed: [] });
        await flushReload(page, stale);

        page.button('Geri al')!.click();
        await page.harness.fixture.whenStable();
        const restore = http.expectOne(BULK);
        expect(restore.request.body).toEqual(bulkBody(null, ['9']));
        restore.flush({ updated: ['9'], notFound: [], failed: [] });
        await flushReload(page, stale);
      });

      it('offers undo only for what was updated, and says what was not', async () => {
        const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
        const page = await open('/');
        const list = page.harness.fixture.debugElement.query(By.directive(HistoryList)).componentInstance as Setter;

        const done = list.setColor(['1', '2', '3'], 'yapildi');
        http.expectOne(BULK).flush({ updated: ['1'], notFound: ['2'], failed: ['3'] });
        await done;
        await flushReload(page);

        const details = messages.mock.calls.map(([m]) => m.detail);
        expect(details).toContain('1 kayıt bulunamadı; değişiklik uygulanmadı.');
        expect(details).toContain('1 kayıt şu an kullanımda olduğu için değiştirilemedi; tekrar deneyin.');
        expect(messages.mock.calls.every(([m]) => m.severity === 'warn')).toBe(true);
        expect(toastText(page.el)).toContain('1 kayıtta renk ‘Yapıldı’ oldu');

        page.button('Geri al')!.click();
        await page.harness.fixture.whenStable();
        const restore = http.expectOne(BULK);
        expect(restore.request.body).toEqual(bulkBody('onemli', ['1']));
        restore.flush({ updated: ['1'], notFound: [], failed: [] });
        await flushReload(page);
      });

      it('offers no undo when nothing was updated', async () => {
        const page = await pick('Yapıldı', 'Telefon');
        http.expectOne(BULK).flush({ updated: [], notFound: ['3'], failed: [] });
        await flushReload(page);
        expect(page.button('Geri al')).toBeUndefined();
      });

      it('shows an error and offers no undo when the request fails', async () => {
        const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
        const page = await pick('Yapıldı', 'Telefon');
        http.expectOne(BULK).flush(null, { status: 500, statusText: 'Server Error' });
        await page.harness.fixture.whenStable();

        expect(messages).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Renk değiştirilemedi.' }));
        expect(page.button('Geri al')).toBeUndefined();
      });

      it('says so when undoing fails', async () => {
        const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
        const page = await pick('Yapıldı', 'Telefon');
        http.expectOne(BULK).flush({ updated: ['3'], notFound: [], failed: [] });
        await flushReload(page);

        page.button('Geri al')!.click();
        await page.harness.fixture.whenStable();
        http.expectOne(BULK).flush(null, { status: 500, statusText: 'Server Error' });
        await flushReload(page);

        expect(messages).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Geri alınamadı.' }));
      });
    });

    it('has no filter bar before there is any recording', async () => {
      const { el } = await open('/', []);
      expect(el.textContent).toContain('Henüz döküm yok');
      expect(el.querySelector('button[aria-pressed]')).toBeNull();
    });
  });
});

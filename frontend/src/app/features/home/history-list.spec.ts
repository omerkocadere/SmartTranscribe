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
import { supportOverlaysInJsdom } from '../../testing/jsdom-style';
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

// Each test renders the whole list with PrimeNG overlays in jsdom and takes 1-4 s on a busy machine: the default 5 s is too tight.
describe('HistoryList', { timeout: 30_000 }, () => {
  supportOverlaysInJsdom();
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
      const chip = (name: string) => Array.from(el.querySelectorAll<HTMLElement>('p-togglebutton[aria-pressed]')).find((b) => b.textContent!.trim().startsWith(name))!;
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

    describe('manage dialog', () => {
      beforeEach(() => {
        // jsdom has no matchMedia, which the PrimeNG overlay motion asks for when a dialog opens.
        vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }));
      });
      afterEach(() => vi.unstubAllGlobals());

      /** Lets the dialog's animation frames run. Not whenStable(): an open request would keep it waiting. */
      const settle = async (harness: { fixture: { detectChanges(): void } }) => {
        await new Promise<void>((resolve) => setTimeout(resolve, 100));
        harness.fixture.detectChanges();
      };

      it('opens from the filter bar, and reloads the list once it is closed', async () => {
        const { harness, button } = await open('/');

        button('Renkleri ve etiketleri yönet')!.click();
        await settle(harness);
        // Opening asks for the recordings once, for the counts; the dialog is on screen.
        http.expectOne('/api/transcripts').flush(RECORDS);
        expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();

        document.body.querySelector<HTMLElement>('.p-dialog-close-button')!.click();
        await settle(harness);

        http.expectOne('/api/transcripts').flush(RECORDS);
      });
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
        const entry = Array.from(document.body.querySelectorAll<HTMLElement>('p-listbox li[role="option"]')).find((b) => b.textContent!.trim() === label)!;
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

    describe('selecting', () => {
      const BULK = '/api/transcripts/organization/bulk';
      const DELETE = '/api/transcripts/bulk-delete';
      const bulkBody = (colorId: string | null, ids: string[]) => ({ ids, setColor: true, colorId, addTagIds: [], removeTagIds: [] });
      const tagBody = (ids: string[], add: string[], remove: string[]) => ({ ids, setColor: false, colorId: null, addTagIds: add, removeTagIds: remove });
      type Internals = { selection: { toggle(id: string): void }; list: { reload(): void }; changeTag(tagId: string, add: boolean): Promise<void>; setColor(ids: string[], colorId: string | null): Promise<void> };

      async function openList(url = '/', items = RECORDS) {
        const page = await open(url, items);
        const tick = (name: string) => page.el.querySelector<HTMLInputElement>(`p-checkbox input[aria-label="${name} kaydını seç"]`)!;
        const selectAll = () => page.el.querySelector<HTMLInputElement>('p-checkbox[data-select-all] input')!;
        const count = () => page.el.querySelector('[data-count]')?.textContent!.replace(/\s+/g, ' ').trim() ?? null;
        const list = () => page.harness.fixture.debugElement.query(By.directive(HistoryList)).componentInstance as Internals;
        const settle = () => page.harness.fixture.whenStable();
        const select = async (...names: string[]) => {
          names.forEach((n) => tick(n).click());
          await settle();
        };
        const flushReload = async (next: TranscriptSummary[] = items) => {
          await vi.waitFor(() => http.expectOne('/api/transcripts').flush(next));
          await settle();
        };
        const menuEntries = (selector: string) => Array.from(document.body.querySelectorAll<HTMLElement>(selector));
        const entry = (selector: string, label: string) => menuEntries(selector).find((b) => (b.closest('label') ?? b).textContent!.trim() === label)!;
        const press = (key: string, init: KeyboardEventInit = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
        return { ...page, tick, selectAll, count, list, settle, select, flushReload, menuEntries, entry, press };
      }

      const toastText = (el: HTMLElement) => el.querySelector('[aria-live="polite"]')!.textContent!.replace(/\s+/g, ' ');

      it('shows the bar only while something is selected, and counts the selected ones', async () => {
        const page = await openList();
        expect(page.count()).toBeNull();

        await page.select('Ünal Bey 01', 'Telefon');

        expect(page.count()).toBe('2 kayıt seçili');
        expect(page.el.querySelector('[role="status"]')!.textContent).toContain('2 kayıt seçili');
        expect(page.tick('Ünal Bey 01').checked).toBe(true);
        expect(page.tick('Toplantı').checked).toBe(false);
      });

      it('shows the checkbox of every row once one is selected', async () => {
        const page = await openList();
        // The PrimeNG checkbox element carries the classes that show and hide it.
        expect(page.tick('Toplantı').closest('p-checkbox')!.className).toContain('opacity-0');
        await page.select('Telefon');
        expect(page.tick('Toplantı').closest('p-checkbox')!.className).not.toContain('opacity-0');
      });

      it('drops a selected recording that is gone from the next refresh', async () => {
        const page = await openList();
        await page.select('Ünal Bey 01', 'Toplantı');
        expect(page.count()).toBe('2 kayıt seçili');

        page.list().list.reload();
        await page.flushReload([RECORDS[0], RECORDS[2]]);

        expect(page.count()).toBe('1 kayıt seçili');
      });

      it('keeps the selection through a refresh that changes nothing', async () => {
        const page = await openList();
        await page.select('Telefon');
        page.list().list.reload();
        await page.flushReload();
        expect(page.count()).toBe('1 kayıt seçili');
      });

      it('says how many of the selected ones the filter hides, and still acts on them', async () => {
        const page = await openList();
        await page.select('Ünal Bey 01', 'Telefon');

        page.chip('Önemli').click();
        await page.settle();
        expect(page.rowNames()).toEqual(['Ünal Bey 01']);
        expect(page.count()).toBe('2 kayıt seçili (1 tanesi gizli)');

        page.button('Renk')!.click();
        await page.settle();
        page.entry('p-listbox li[role="option"]', 'Yapıldı').click();
        await page.settle();
        expect(http.expectOne(BULK).request.body).toEqual(bulkBody('yapildi', ['1', '3']));
        // Left unanswered on purpose: the test only needs to know who was sent.
      });

      it('keeps the selection when the sort changes', async () => {
        const page = await openList();
        await page.select('Telefon');
        await page.router.navigate([], { queryParams: { sira: 'eski' } });
        await page.settle();
        expect(page.count()).toBe('1 kayıt seçili');
        expect(page.rowNames()).toEqual(['Telefon', 'Toplantı', 'Ünal Bey 01']);
      });

      describe('select all', () => {
        it('is three-state: none, some, all', async () => {
          const page = await openList();
          expect([page.selectAll().checked, page.selectAll().indeterminate]).toEqual([false, false]);

          await page.select('Telefon');
          expect([page.selectAll().checked, page.selectAll().indeterminate]).toEqual([false, true]);

          await page.select('Toplantı', 'Ünal Bey 01');
          expect([page.selectAll().checked, page.selectAll().indeterminate]).toEqual([true, false]);
        });

        it('selects everything, and unselects everything when it is already everything', async () => {
          const page = await openList();
          page.selectAll().click();
          await page.settle();
          expect(page.count()).toBe('3 kayıt seçili');

          page.selectAll().click();
          await page.settle();
          expect(page.count()).toBeNull();
        });

        it('selects the rest when some are selected', async () => {
          const page = await openList();
          await page.select('Telefon');
          page.selectAll().click();
          await page.settle();
          expect(page.count()).toBe('3 kayıt seçili');
        });

        it('selects only the filtered recordings, and leaves the hidden ones alone', async () => {
          const page = await openList('/?renk=onemli,yapilacak');
          page.selectAll().click();
          await page.settle();
          expect(page.count()).toBe('2 kayıt seçili');
          expect(page.tick('Ünal Bey 01').checked).toBe(true);

          page.selectAll().click();
          await page.settle();
          expect(page.count()).toBeNull();
        });
      });

      describe('Shift+click', () => {
        const shiftClick = (box: HTMLInputElement) => box.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));

        it('selects the range between the last click and this one, in the order on screen', async () => {
          const page = await openList('/?sira=eski'); // Telefon, Toplantı, Ünal Bey 01
          await page.select('Telefon');
          shiftClick(page.tick('Ünal Bey 01'));
          await page.settle();
          expect(page.count()).toBe('3 kayıt seçili');
        });

        it('does not take the recordings the filter hides into the range', async () => {
          const page = await openList('/?renk=onemli,yapilacak'); // Ünal Bey 01, Telefon; Toplantı is hidden between them
          await page.select('Ünal Bey 01');
          shiftClick(page.tick('Telefon'));
          await page.settle();
          expect(page.count()).toBe('2 kayıt seçili');
        });
      });

      describe('Escape', () => {
        it('clears the selection', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01');
          page.press('Escape');
          await page.settle();
          expect(page.count()).toBeNull();
          expect(page.tick('Ünal Bey 01').checked).toBe(false);
        });

        it('puts focus on "Tümünü seç" when it was inside the bar, which goes away with the selection', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01');
          page.button('Renk')!.focus();
          expect(document.activeElement).toBe(page.button('Renk'));

          page.press('Escape');
          await page.settle();

          expect(page.count()).toBeNull();
          expect(document.activeElement).toBe(page.selectAll());
        });

        it('does nothing when nothing is selected', async () => {
          const page = await openList();
          const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
          document.dispatchEvent(event);
          expect(event.defaultPrevented).toBe(false);
        });

        it('closes an open menu first and leaves the selection', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01');
          page.button('Renk')!.click();
          await page.settle();
          expect(page.menuEntries('p-listbox li[role="option"]').length).toBeGreaterThan(0);

          page.press('Escape');
          await page.settle();
          await vi.waitFor(() => expect(page.menuEntries('p-listbox li[role="option"]')).toEqual([]));
          expect(page.count()).toBe('1 kayıt seçili');

          page.press('Escape');
          await page.settle();
          expect(page.count()).toBeNull();
        });

        it('is left to the search box, which clears its own text with it', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01');
          const search = page.el.querySelector<HTMLInputElement>('input[aria-label="Kayıtlarda ara"]')!;
          search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await page.settle();
          expect(page.count()).toBe('1 kayıt seçili');
        });
      });

      it('lets go of the selection with "Seçimi bırak", and puts focus on "select all" since the bar is gone', async () => {
        const page = await openList();
        await page.select('Ünal Bey 01');
        page.button('Seçimi bırak')!.click();
        await page.settle();
        expect(page.count()).toBeNull();
        expect(document.activeElement).toBe(page.selectAll());
      });

      it('keeps the bar clear of the undo toast: it publishes its height while it is there', async () => {
        const page = await openList();
        const height = () => document.documentElement.style.getPropertyValue('--bulk-bar-h');
        expect(height()).toBe('');
        await page.select('Ünal Bey 01');
        expect(height()).toMatch(/^\d+px$/);
        page.button('Seçimi bırak')!.click();
        await page.settle();
        expect(height()).toBe('');
      });

      describe('color', () => {
        it('gives the picked color to all selected recordings with one request, keeps the selection, and offers undo', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı');

          page.button('Renk')!.click();
          await page.settle();
          page.entry('p-listbox li[role="option"]', 'Yapıldı').click();
          await page.settle();

          const req = http.expectOne(BULK);
          expect(req.request.body).toEqual(bulkBody('yapildi', ['1', '2']));
          req.flush({ updated: ['1', '2'], notFound: [], failed: [] });
          await page.flushReload();

          expect(toastText(page.el)).toContain('2 kayıtta renk ‘Yapıldı’ oldu');
          expect(page.count()).toBe('2 kayıt seçili');

          page.button('Geri al')!.click();
          await page.settle();
          const undo = http.match(BULK).map((r) => r.request.body);
          expect(undo).toEqual([bulkBody('onemli', ['1']), bulkBody(null, ['2'])]);
          http.verify();
        });

        it('removes the color from all of them with "Rengi kaldır"', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01', 'Telefon');
          page.button('Renk')!.click();
          await page.settle();
          page.entry('p-listbox li[role="option"]', 'Rengi kaldır').click();
          await page.settle();
          expect(http.expectOne(BULK).request.body).toEqual(bulkBody(null, ['1', '3']));
        });
      });

      describe('tags', () => {
        const openTags = async (page: Awaited<ReturnType<typeof openList>>) => {
          page.button('Etiket')!.click();
          await page.settle();
        };
        const box = (page: Awaited<ReturnType<typeof openList>>, name: string) =>
          page.entry('p-checkbox', name).closest('label')!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
        /** What a screen reader gets: on all (true), on some (mixed), on none (false). */
        const stateOf = (input: HTMLInputElement) => (input.indeterminate ? 'mixed' : String(input.checked));
        const WITH_UNAL = (id: string) => RECORDS.map((r) => (r.id === id ? { ...r, tagIds: ['unal'] } : r));

        it('shows a tag on only some of the selected as indeterminate', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı');
          await openTags(page);
          expect(stateOf(box(page, 'Ünal Bey'))).toBe('mixed');
        });

        it('adds it to the ones that lack it only, announces it, and undo takes it away from those again', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı');
          await openTags(page);

          box(page, 'Ünal Bey').click();
          await page.settle();
          const req = http.expectOne(BULK);
          expect(req.request.body).toEqual(tagBody(['2'], ['unal'], []));
          req.flush({ updated: ['2'], notFound: [], failed: [] });
          await page.flushReload([RECORDS[0], { ...RECORDS[1], tagIds: ['unal'] }, RECORDS[2]]);

          expect(toastText(page.el)).toContain('1 kayda ‘Ünal Bey’ etiketi eklendi');
          expect(page.count()).toBe('2 kayıt seçili');
          expect(stateOf(box(page, 'Ünal Bey'))).toBe('true');

          page.button('Geri al')!.click();
          await page.settle();
          const undo = http.expectOne(BULK);
          expect(undo.request.body).toEqual(tagBody(['2'], [], ['unal']));
          undo.flush({ updated: ['2'], notFound: [], failed: [] });
          await page.flushReload();
        });

        it('removes a tag that all of them have, and undo puts it back on those', async () => {
          const page = await openList('/', WITH_UNAL('2'));
          await page.select('Ünal Bey 01', 'Toplantı');
          await openTags(page);
          expect(stateOf(box(page, 'Ünal Bey'))).toBe('true');

          box(page, 'Ünal Bey').click();
          await page.settle();
          const req = http.expectOne(BULK);
          expect(req.request.body).toEqual(tagBody(['1', '2'], [], ['unal']));
          req.flush({ updated: ['1', '2'], notFound: [], failed: [] });
          await page.flushReload(RECORDS.map((r) => ({ ...r, tagIds: [] })));

          expect(toastText(page.el)).toContain('2 kayıttan ‘Ünal Bey’ etiketi çıkarıldı');
          page.button('Geri al')!.click();
          await page.settle();
          const undo = http.expectOne(BULK);
          expect(undo.request.body).toEqual(tagBody(['1', '2'], ['unal'], []));
          undo.flush({ updated: ['1', '2'], notFound: [], failed: [] });
          await page.flushReload();
        });

        it('undoes only what was updated, and says what was not', async () => {
          const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
          const page = await openList();
          await page.select('Toplantı', 'Telefon');
          await openTags(page);

          box(page, 'Ünal Bey').click();
          await page.settle();
          const req = http.expectOne(BULK);
          expect(req.request.body).toEqual(tagBody(['2', '3'], ['unal'], []));
          req.flush({ updated: ['2'], notFound: ['3'], failed: [] });
          await page.flushReload();

          expect(messages.mock.calls.map(([m]) => m.detail)).toContain('1 kayıt bulunamadı; değişiklik uygulanmadı.');
          expect(toastText(page.el)).toContain('1 kayda ‘Ünal Bey’ etiketi eklendi');

          page.button('Geri al')!.click();
          await page.settle();
          const undo = http.expectOne(BULK);
          expect(undo.request.body).toEqual(tagBody(['2'], [], ['unal']));
          undo.flush({ updated: ['2'], notFound: [], failed: [] });
          await page.flushReload();
        });

        it('says so when some could not be changed because they are busy', async () => {
          const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
          const page = await openList();
          await page.select('Toplantı');
          await openTags(page);
          box(page, 'Ünal Bey').click();
          await page.settle();
          http.expectOne(BULK).flush({ updated: [], notFound: [], failed: ['2'] });
          await page.flushReload();

          expect(messages).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', detail: '1 kayıt şu an kullanımda olduğu için değiştirilemedi; tekrar deneyin.' }));
          expect(page.button('Geri al')).toBeUndefined();
        });

        it('shows an error when the request fails', async () => {
          const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
          const page = await openList();
          await page.select('Toplantı');
          await openTags(page);
          box(page, 'Ünal Bey').click();
          await page.settle();
          http.expectOne(BULK).flush(null, { status: 500, statusText: 'Server Error' });
          await page.settle();
          expect(messages).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Etiket değiştirilemedi.' }));
          expect(stateOf(box(page, 'Ünal Bey'))).toBe('false');
        });

        it('leaves a half-checked tag half-checked when the request fails', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı');
          await openTags(page);
          box(page, 'Ünal Bey').click();
          await page.settle();
          http.expectOne(BULK).flush(null, { status: 500, statusText: 'Server Error' });
          await page.settle();
          expect(stateOf(box(page, 'Ünal Bey'))).toBe('mixed');
        });

        it('sends nothing when every selected recording is already in the state asked for', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01');
          await page.list().changeTag('unal', true);
          http.expectNone(BULK);
        });

        it('creates a new tag and then adds it to all of them', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı');
          await openTags(page);
          const search = document.body.querySelector<HTMLInputElement>('input[aria-label="Etiket ara ya da oluştur"]')!;
          search.value = 'Fatura';
          search.dispatchEvent(new Event('input', { bubbles: true }));
          await page.settle();
          page.entry('button', '+ "Fatura" etiketini oluştur ve ekle').click();

          const created = await vi.waitFor(() => http.expectOne('/api/organizer/tags'));
          expect(created.request.body).toEqual({ name: 'Fatura' });
          created.flush({ id: 'fatura', name: 'Fatura' });
          await vi.waitFor(() => http.expectOne('/api/organizer').flush({ ...CATALOG, tags: [...CATALOG.tags, { id: 'fatura', name: 'Fatura' }] }));

          const req = await vi.waitFor(() => http.expectOne(BULK));
          expect(req.request.body).toEqual(tagBody(['1', '2'], ['fatura'], []));
          req.flush({ updated: ['1', '2'], notFound: [], failed: [] });
          await page.flushReload();
          expect(toastText(page.el)).toContain('2 kayda ‘Fatura’ etiketi eklendi');
        });

        it('shows the reason and adds nothing when the tag cannot be created', async () => {
          const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
          const page = await openList();
          await page.select('Toplantı');
          await openTags(page);
          const search = document.body.querySelector<HTMLInputElement>('input[aria-label="Etiket ara ya da oluştur"]')!;
          search.value = 'Fatura';
          search.dispatchEvent(new Event('input', { bubbles: true }));
          await page.settle();
          page.entry('button', '+ "Fatura" etiketini oluştur ve ekle').click();

          const created = await vi.waitFor(() => http.expectOne('/api/organizer/tags'));
          created.flush({ detail: 'En fazla 200 etiket olabilir.' }, { status: 409, statusText: 'Conflict' });
          await vi.waitFor(() =>
            expect(messages).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Etiket oluşturulamadı', detail: 'En fazla 200 etiket olabilir.' })),
          );
          http.expectNone(BULK);
        });
      });

      describe('delete', () => {
        /** Clicks Sil, which only asks; returns what was asked and a way to say yes. */
        async function ask(page: Awaited<ReturnType<typeof openList>>) {
          const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
          page.button('Sil')!.click();
          await page.settle();
          const options = confirm.mock.calls[0][0];
          return { options, accept: () => options.accept!() as unknown as Promise<void> };
        }

        it('asks first, and says how many go with their audio files', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı');
          const { options } = await ask(page);
          expect(options.message).toBe('2 kayıt ve ses dosyaları kalıcı olarak silinecek.');
          http.expectNone(DELETE);
        });

        it('deletes them with one request, clears the selection and reloads', async () => {
          const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı');
          const { accept } = await ask(page);

          const done = accept();
          const req = http.expectOne(DELETE);
          expect(req.request.method).toBe('POST');
          expect(req.request.body).toEqual({ ids: ['1', '2'] });
          req.flush({ deleted: ['1', '2'], skipped: [], notFound: [], failed: [] });
          await done;
          await page.flushReload([RECORDS[2]]);

          expect(page.count()).toBeNull();
          expect(page.rowNames()).toEqual(['Telefon']);
          expect(messages).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }));
          expect(page.button('Geri al')).toBeUndefined();
        });

        it('says how many were not deleted because they are still being processed', async () => {
          const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı');
          const { accept } = await ask(page);

          const done = accept();
          http.expectOne(DELETE).flush({ deleted: ['1'], skipped: ['2'], notFound: [], failed: [] });
          await done;
          await page.flushReload([RECORDS[1], RECORDS[2]]);

          expect(messages).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', detail: '1 kayıt işlendiği için silinmedi.' }));
          expect(page.count()).toBeNull();
        });

        it('says so about the ones that were not found and the ones that are busy', async () => {
          const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı', 'Telefon');
          const { accept } = await ask(page);

          const done = accept();
          http.expectOne(DELETE).flush({ deleted: [], skipped: [], notFound: ['1'], failed: ['2', '3'] });
          await done;
          await page.flushReload();

          const details = messages.mock.calls.map(([m]) => m.detail);
          expect(details).toContain('1 kayıt bulunamadı; değişiklik uygulanmadı.');
          expect(details).toContain('2 kayıt şu an kullanımda olduğu için silinemedi; tekrar deneyin.');
        });

        it('keeps the selection and shows an error when the request fails', async () => {
          const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
          const page = await openList();
          await page.select('Ünal Bey 01');
          const { accept } = await ask(page);

          const done = accept();
          http.expectOne(DELETE).flush(null, { status: 500, statusText: 'Server Error' });
          await done;

          expect(messages).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Silinemedi' }));
          expect(page.count()).toBe('1 kayıt seçili');
        });
      });

      describe('when the list is gone before a request comes back', () => {
        async function createList() {
          const fixture = TestBed.createComponent(HistoryList);
          flushCatalog();
          TestBed.tick();
          http.expectOne('/api/transcripts').flush(RECORDS);
          await fixture.whenStable();
          return { fixture, list: fixture.componentInstance as unknown as Internals };
        }

        it('does not offer an undo for a color change', async () => {
          const { fixture, list } = await createList();
          const done = list.setColor(['3'], 'yapildi');
          fixture.destroy();
          http.expectOne(BULK).flush({ updated: ['3'], notFound: [], failed: [] });
          await done;
          expect(TestBed.inject(UndoService).current()).toBeNull();
        });

        it('does not offer an undo for a tag change', async () => {
          const { fixture, list } = await createList();
          list.selection.toggle('3');
          const done = list.changeTag('unal', true);
          fixture.destroy();
          http.expectOne(BULK).flush({ updated: ['3'], notFound: [], failed: [] });
          await done;
          expect(TestBed.inject(UndoService).current()).toBeNull();
        });
      });
    });

    it('has no filter bar before there is any recording', async () => {
      const { el } = await open('/', []);
      expect(el.textContent).toContain('Henüz döküm yok');
      expect(el.querySelector('p-togglebutton[aria-pressed]')).toBeNull();
    });
  });
});

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { OrganizerCatalog, TranscriptSummary } from '@core/api/models';
import { OrganizationEvents } from '@core/organizer/organization-events';
import { TONES } from '@core/organizer/tones';
import { UndoService } from '@core/organizer/undo';
import { UndoToast } from '@core/organizer/undo-toast';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Drawer } from 'primeng/drawer';
import { detail, summary } from '../../testing/fixtures';
import { supportOverlaysInJsdom } from '../../testing/jsdom-style';
import { ListReturn } from './list-return';
import { RecordingsTable } from './recordings-table';

const CATALOG: OrganizerCatalog = {
  colors: [
    { id: 'onemli', name: 'Önemli', tone: 'red' },
    { id: 'yapilacak', name: 'Yapılacak', tone: 'yellow' },
    { id: 'yapildi', name: 'Yapıldı', tone: 'green' },
  ],
  tags: [{ id: 'unal', name: 'Ünal Bey' }],
};

/** The table plus the toast it feeds, the way the pages put them together. */
@Component({ imports: [RecordingsTable, UndoToast], template: '<app-recordings-table /><app-undo-toast />' })
class Host {}

/** The home page's short version. */
@Component({ imports: [RecordingsTable], template: '<app-recordings-table [compact]="true" />' })
class CompactHost {}

/** With the app shell's confirm dialog in the page, closed: its empty host must not count as an open dialog. */
@Component({ imports: [RecordingsTable, ConfirmDialog], template: '<p-confirmdialog /><app-recordings-table />' })
class ShellHost {}

/** Stands in for the recording page. */
@Component({ template: '' })
class Detail {}

// Each test renders the whole table with PrimeNG overlays in jsdom and takes 1-4 s on a busy machine: the default 5 s is too tight.
describe('RecordingsTable', { timeout: 30_000 }, () => {
  supportOverlaysInJsdom();
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: Host },
          { path: 'kisa', component: CompactHost },
          { path: 'kabuk', component: ShellHost },
          { path: 't/:id', component: Detail },
        ]),
        MessageService,
        ConfirmationService,
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    TestBed.inject(UndoService).dismiss();
    http.verify();
    document.body.querySelectorAll('.p-popover, .p-datatable-filter-overlay, .p-select-overlay').forEach((e) => e.remove());
  });

  /** The table asks for the color/tag catalog when it opens; every test has to answer it. */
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

    TestBed.createComponent(RecordingsTable);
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
    TestBed.createComponent(RecordingsTable);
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

  it('reloads when a recording page saved a color, tag or note after the list was loaded', async () => {
    const fixture = TestBed.createComponent(RecordingsTable);
    flushCatalog();
    TestBed.tick();
    http.expectOne('/api/transcripts').flush([summary('ready')]);
    await fixture.whenStable();
    http.expectNone('/api/transcripts');

    TestBed.inject(OrganizationEvents).notifySaved();
    TestBed.tick();

    await vi.waitFor(() => http.expectOne('/api/transcripts').flush([summary('ready', { note: 'yeni' })]));
    await fixture.whenStable();
  });

  it('takes its undo offer away when it is destroyed, so it cannot come back on another visit', async () => {
    const undo = TestBed.inject(UndoService);
    const fixture = TestBed.createComponent(RecordingsTable);
    flushCatalog();
    TestBed.tick();
    http.expectOne('/api/transcripts').flush([]);
    await fixture.whenStable();

    undo.offer('1 kayıtta renk kaldırıldı', async () => undefined);
    fixture.destroy();

    expect(undo.current()).toBeNull();
  });

  it('shows the empty state text when there is no recording at all', async () => {
    const fixture = TestBed.createComponent(RecordingsTable);
    fixture.componentRef.setInput('emptyText', 'Henüz döküm yok. İlk kaydını yukarı bırak.');
    flushCatalog();
    TestBed.tick();
    http.expectOne('/api/transcripts').flush([]);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Henüz döküm yok. İlk kaydını yukarı bırak.');
    expect(fixture.nativeElement.querySelector('p-table')).toBeNull();
  });

  it('shows status label and part progress while transcribing', async () => {
    const fixture = TestBed.createComponent(RecordingsTable);
    flushCatalog();
    TestBed.tick();
    http.expectOne('/api/transcripts').flush([summary('transcribing', { partsTotal: 3, partsDone: 1 })]);
    await fixture.whenStable();
    const status = (fixture.nativeElement as HTMLElement).querySelector('tbody p-tag:not([data-tag])')!;
    expect(status.textContent).toContain('Yazıya dökülüyor 1/3');
  });

  describe('loading', () => {
    const LIST = [summary('ready', { id: '1', name: 'Ünal Bey 01' }), summary('ready', { id: '2', name: 'Toplantı' })];
    const skeletonRows = (el: HTMLElement) => el.querySelectorAll('tbody tr[data-skeleton-row]');
    const status = (el: HTMLElement) => el.querySelector('[data-load-status]')!.textContent!.trim();
    const tableBusy = (el: HTMLElement) => el.querySelector('table')!.getAttribute('aria-busy');
    const refreshButton = (el: HTMLElement) => Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.trim() === 'Yenile')!;
    /** The table, asked for its list and its catalog, neither answered yet. */
    function start(compact = false) {
      const fixture = TestBed.createComponent(RecordingsTable);
      if (compact) fixture.componentRef.setInput('compact', true);
      flushCatalog();
      fixture.detectChanges();
      const request = http.expectOne('/api/transcripts');
      fixture.detectChanges();
      return { fixture, el: fixture.nativeElement as HTMLElement, request };
    }

    it('shows skeleton rows in the table until the list arrives, and drops them when it does', async () => {
      const { fixture, el, request } = start();

      expect(skeletonRows(el).length).toBe(8);
      expect(el.querySelectorAll('tbody tr[data-skeleton-row] p-skeleton').length).toBeGreaterThan(8);
      // The table and its header are there already; there is no word and no empty table message.
      expect(el.querySelector('p-table thead')).not.toBeNull();
      expect(el.querySelector('tbody tr[data-id]')).toBeNull();
      expect(el.querySelector('.p-datatable-empty-message')).toBeNull();
      expect(el.querySelector('.p-paginator')).toBeNull();
      expect(Array.from(el.querySelectorAll('p, span')).filter((e) => !e.classList.contains('sr-only') && e.textContent!.includes('Yükleniyor'))).toEqual([]);

      request.flush(LIST);
      await fixture.whenStable();

      expect(skeletonRows(el).length).toBe(0);
      expect(el.querySelectorAll('tbody tr[data-id]').length).toBe(2);
      expect(el.querySelector('.p-paginator')).not.toBeNull();
    });

    for (const compact of [false, true]) {
      it(`has a skeleton cell for every column of the ${compact ? 'home page' : 'recordings page'} table`, () => {
        const { el, request } = start(compact);
        const columns = el.querySelectorAll('thead th').length;
        expect(columns).toBe(compact ? 8 : 9);
        for (const row of Array.from(skeletonRows(el))) expect(row.children.length).toBe(columns);
        request.flush([]);
      });
    }

    it('hides the skeleton from assistive technology and says that the table is busy, then that the list is here', async () => {
      const { fixture, el, request } = start();

      expect(Array.from(skeletonRows(el)).every((row) => row.getAttribute('aria-hidden') === 'true')).toBe(true);
      expect(el.querySelector('p-skeleton')!.getAttribute('aria-hidden')).toBe('true');
      expect(tableBusy(el)).toBe('true');
      const live = el.querySelector('[data-load-status]')!;
      expect(live.getAttribute('aria-live')).toBe('polite');
      expect(live.classList).toContain('sr-only');
      expect(status(el)).toBe('Yükleniyor…');

      request.flush(LIST);
      await fixture.whenStable();

      expect(tableBusy(el)).toBeNull();
      expect(status(el)).toBe('Liste yüklendi');
    });

    it('shimmers the skeleton', async () => {
      const { fixture, el, request } = start();
      expect(el.querySelector('p-skeleton')!.classList).not.toContain('p-skeleton-animation-none');
      request.flush([]);
      await fixture.whenStable();
    });

    it('does not shimmer the skeleton when the system asks for less motion', async () => {
      vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {} }));
      const { fixture, el, request } = start();
      expect(el.querySelector('p-skeleton')!.classList).toContain('p-skeleton-animation-none');
      request.flush([]);
      await fixture.whenStable();
    });

    it('shows "Yenile" as busy, and the table as busy, while it fetches the list again; the old rows stay', async () => {
      const { fixture, el, request } = start();
      request.flush(LIST);
      await fixture.whenStable();
      expect(refreshButton(el).querySelector('.p-button-loading-icon')).toBeNull();

      refreshButton(el).click();
      fixture.detectChanges();
      expect(refreshButton(el).querySelector('.p-button-loading-icon')).not.toBeNull();
      expect(refreshButton(el).disabled).toBe(true);
      expect(tableBusy(el)).toBe('true');
      expect(status(el)).toBe('Yükleniyor…');
      expect(skeletonRows(el).length).toBe(0);
      expect(el.querySelectorAll('tbody tr[data-id]').length).toBe(2);

      (await vi.waitFor(() => http.expectOne('/api/transcripts'))).flush(LIST);
      await fixture.whenStable();
      expect(refreshButton(el).querySelector('.p-button-loading-icon')).toBeNull();
      expect(tableBusy(el)).toBeNull();
      expect(status(el)).toBe('Liste yüklendi');
    });

    it('polls quietly: no skeleton, no busy button, no busy table and no new announcement', async () => {
      vi.useFakeTimers();
      const { fixture, el, request } = start();
      request.flush([summary('transcribing', { id: '1', name: 'Ünal Bey 01' })]);
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(status(el)).toBe('Liste yüklendi');

      await vi.advanceTimersByTimeAsync(2000);
      fixture.detectChanges();
      const poll = http.expectOne('/api/transcripts');
      fixture.detectChanges();

      expect(skeletonRows(el).length).toBe(0);
      expect(refreshButton(el).querySelector('.p-button-loading-icon')).toBeNull();
      expect(tableBusy(el)).toBeNull();
      expect(status(el)).toBe('Liste yüklendi');
      expect(el.querySelectorAll('tbody tr[data-id]').length).toBe(1);
      poll.flush([summary('ready', { id: '1', name: 'Ünal Bey 01' })]);
    });

    it('says so, with "Tekrar dene", when the list cannot be fetched, and keeps saying so while it tries again', async () => {
      vi.useFakeTimers();
      const { fixture, el, request } = start();
      request.flush(null, { status: 500, statusText: 'Server Error' });
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      expect(el.querySelector('[role="alert"]')!.textContent).toContain('Liste alınamadı');
      expect(skeletonRows(el).length).toBe(0);
      expect(el.querySelector('p-table')).toBeNull();
      const retry = () => Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.trim() === 'Tekrar dene')!;
      expect(retry()).toBeDefined();

      // The automatic retry: the words stay, the skeleton does not come back.
      await vi.advanceTimersByTimeAsync(5000);
      fixture.detectChanges();
      const again = http.expectOne('/api/transcripts');
      fixture.detectChanges();
      expect(el.querySelector('[role="alert"]')).not.toBeNull();
      expect(skeletonRows(el).length).toBe(0);
      expect(retry().querySelector('.p-button-loading-icon')).not.toBeNull();
      again.flush(null, { status: 500, statusText: 'Server Error' });
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(retry().querySelector('.p-button-loading-icon')).toBeNull();

      // The button asks at once.
      retry().click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      http.expectOne('/api/transcripts').flush(LIST);
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(el.querySelector('[role="alert"]')).toBeNull();
      expect(el.querySelectorAll('tbody tr[data-id]').length).toBe(2);
      expect(status(el)).toBe('Liste yüklendi');
    });

    it('shows the empty text, not skeleton rows, once an empty list has arrived', async () => {
      const { fixture, el, request } = start();
      request.flush([]);
      await fixture.whenStable();
      expect(skeletonRows(el).length).toBe(0);
      expect(el.textContent).toContain('Henüz döküm yok');
    });
  });

  describe('organizing', () => {
    // 1 Önemli + Ünal Bey with a note, 2 no color and no note, 3 Yapılacak. Newest first: 1, 2, 3.
    const RECORDS: TranscriptSummary[] = [
      summary('ready', { id: '1', name: 'Ünal Bey 01', createdAt: '2026-10-20T10:00:00+03:00', colorId: 'onemli', tagIds: ['unal'], note: 'Teklifi gönder' }),
      summary('ready', { id: '2', name: 'Toplantı', createdAt: '2026-10-19T10:00:00+03:00' }),
      summary('ready', { id: '3', name: 'Telefon', createdAt: '2026-10-18T10:00:00+03:00', colorId: 'yapilacak' }),
    ];

    /** A drawer that opens asks for its recording; this answers it. */
    const answerDrawer = async (id: string, name: string) => {
      const request = await vi.waitFor(() => http.expectOne((r) => r.method === 'GET' && r.url === `/api/transcripts/${id}`));
      request.flush(detail({ id, name }));
      await vi.waitFor(() => expect(document.body.querySelector('.p-drawer app-transcript-view [data-meta]')).not.toBeNull());
    };

    // Tests that only look at the address still open a drawer, and its recording has to be answered before the requests are verified.
    afterEach(() => {
      for (const request of http.match((r) => r.method === 'GET' && /^\/api\/transcripts\/[^/]+$/.test(r.url))) {
        request.flush(detail({ id: request.request.url.split('/').pop() }));
      }
    });

    async function open(url: string, items = RECORDS, catalog = CATALOG) {
      const harness = await RouterTestingHarness.create(url);
      http.expectOne('/api/transcripts').flush(items);
      http.expectOne('/api/organizer').flush(catalog);
      await harness.fixture.whenStable();
      const el = harness.routeNativeElement as HTMLElement;
      const rows = () => Array.from(el.querySelectorAll<HTMLElement>('tbody tr[data-id]'));
      const rowNames = () => rows().map((r) => r.querySelector('[data-name]')!.textContent!.trim());
      const button = (label: string) => Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.trim() === label);
      const header = (label: string) => Array.from(el.querySelectorAll<HTMLElement>('thead th')).find((th) => th.textContent!.trim() === label)!;
      const funnel = (column: 'Renk' | 'Etiket') => el.querySelector<HTMLButtonElement>(`button[aria-label^="${column} filtresi"]`)!;
      const settle = () => harness.fixture.whenStable();
      /** Opens a column's filter menu and returns its options (in the page body, where PrimeNG puts the overlay). */
      const openFilter = async (column: 'Renk' | 'Etiket') => {
        funnel(column).click();
        await settle();
        const menu = document.body.querySelector<HTMLElement>(`[role="dialog"][aria-label="${column} filtresi"]`)!;
        return Array.from(menu.querySelectorAll<HTMLElement>('li[role="option"]'));
      };
      const pick = async (column: 'Renk' | 'Etiket', label: string) => {
        const options = await openFilter(column);
        options.find((o) => o.getAttribute('aria-label') === label)!.click();
        await settle();
      };
      return { harness, el, rows, rowNames, button, header, funnel, settle, openFilter, pick, router: TestBed.inject(Router) };
    }

    it('is a PrimeNG table with funnel filter buttons on the Renk and Etiketler columns', async () => {
      const { el, funnel } = await open('/');
      expect(el.querySelector('p-table table[role="table"]')).not.toBeNull();
      const headers = Array.from(el.querySelectorAll('thead th')).map((th) => th.textContent!.trim());
      expect(headers).toEqual(['', 'Renk', 'Ad', 'Etiketler', 'Tarih', 'Süre', 'Not', 'Durum', 'İşlemler']);
      for (const column of ['Renk', 'Etiket'] as const) {
        const button = funnel(column);
        expect(button.getAttribute('aria-label')).toBe(`${column} filtresi`);
        expect(button.getAttribute('aria-haspopup')).toBe('true');
        expect(button.querySelector('[data-filter-icon]')!.className).toContain('pi-filter');
        expect(button.querySelector('[data-filter-icon]')!.className).not.toContain('pi-filter-fill');
      }
      expect(el.querySelector('.p-paginator')).not.toBeNull();
    });

    it('shows only the recordings of the color in the URL, and how many of them', async () => {
      const { el, rowNames } = await open('/?renk=onemli');
      expect(rowNames()).toEqual(['Ünal Bey 01']);
      expect(el.textContent).toContain('3 kayıttan 1 tanesi gösteriliyor');
    });

    it('fills the funnel of a filtered column and says how many are picked', async () => {
      const { funnel } = await open('/?renk=onemli,yok');
      expect(funnel('Renk').getAttribute('aria-label')).toBe('Renk filtresi, 2 seçili');
      expect(funnel('Renk').querySelector('[data-filter-icon]')!.className).toContain('pi-filter-fill');
      expect(funnel('Etiket').querySelector('[data-filter-icon]')!.className).not.toContain('pi-filter-fill');
    });

    it('clears the filter from the URL and brings every recording back', async () => {
      const { harness, router, button, rowNames, el } = await open('/?renk=onemli&sira=eski');

      button('Filtreleri temizle')!.click();
      await harness.fixture.whenStable();

      expect(router.url).toBe('/?sira=eski');
      expect(rowNames()).toEqual(['Telefon', 'Toplantı', 'Ünal Bey 01']);
      expect(el.textContent).not.toContain('tanesi gösteriliyor');
    });

    it('clears the search box with "Filtreleri temizle"', async () => {
      const { button, el, settle } = await open('/?q=telefon');
      const search = el.querySelector<HTMLInputElement>('input[aria-label="Kayıtlarda ara"]')!;
      expect(search.value).toBe('telefon');

      button('Filtreleri temizle')!.click();
      await settle();

      expect(search.value).toBe('');
    });

    it('lists the colors with their counts in the Renk filter menu, which is a named dialog', async () => {
      const { openFilter } = await open('/');
      const options = await openFilter('Renk');
      const entries = options.map((o) => Array.from(o.querySelectorAll('span span')).map((s) => s.textContent!.trim()).filter(Boolean).join(' · '));
      expect(entries).toEqual(['Önemli · 1', 'Yapılacak · 1', 'Yapıldı · 0', 'Renksiz · 1']);
      expect(document.body.querySelector('[role="dialog"][aria-label="Renk filtresi"] p-listbox [aria-label="Renk"]')).not.toBeNull();
    });

    it('has no empty strip under the last option of a filter menu: no button bar, no gap for the remove-rule button', async () => {
      const { openFilter } = await open('/');
      await openFilter('Renk');

      const menu = document.body.querySelector<HTMLElement>('[role="dialog"][aria-label="Renk filtresi"]')!;
      expect(menu.querySelector('.p-datatable-filter-buttonbar')!.classList).toContain('hidden!');
      expect(menu.querySelector('.p-datatable-filter-rule')!.classList).toContain('gap-0');
    });

    it('sets the header as large as the rows (text-sm)', async () => {
      const { el } = await open('/');
      expect(el.querySelector('thead')!.classList).toContain('text-sm');
    });

    it('keeps its columns where they are: a fixed layout with a width on every header cell but the name', async () => {
      const { el } = await open('/');
      // The widths come from the header cells, not from what the rows hold, so a filter, a search or a page does not move a column.
      expect(el.querySelector<HTMLElement>('p-table table')!.style.tableLayout).toBe('fixed');
      const widths = Array.from(el.querySelectorAll<HTMLElement>('thead th')).map((th) => Array.from(th.classList).find((c) => /^(xl:)?w-/.test(c)) ?? null);
      expect(widths).toEqual(['w-10', 'w-36', null, 'w-32', 'w-40', 'w-24', 'w-12', 'w-32', 'w-20']);
    });

    it('shows the duration from the xl width up only, so the row fits a tablet without a scroll of its own', async () => {
      const { el } = await open('/');
      const header = Array.from(el.querySelectorAll<HTMLElement>('thead th')).find((th) => th.textContent!.trim() === 'Süre')!;
      expect(header.classList).toContain('hidden');
      expect(header.classList).toContain('xl:table-cell');
      expect(el.querySelector('tbody tr td[class~="xl:table-cell"]')!.classList).toContain('hidden');
    });

    it('cuts a long tag name inside its column instead of pushing it over the next one', async () => {
      const catalog = { ...CATALOG, tags: [{ id: 'uzun', name: 'Çok uzun bir etiket adı burada yazılı' }] };
      const { rows } = await open('/', [summary('ready', { id: '9', tagIds: ['uzun'] })], catalog);
      const tag = rows()[0].querySelector('p-tag[data-tag]')!;
      expect(tag.classList).toContain('max-w-full');
      expect(tag.querySelector('.p-tag-label')!.classList).toContain('truncate');
    });

    it('writes a picked color to the URL and narrows the list', async () => {
      const { router, rowNames, pick, funnel } = await open('/');

      await pick('Renk', 'Yapılacak');

      expect(router.url).toBe('/?renk=yapilacak');
      expect(rowNames()).toEqual(['Telefon']);
      expect(funnel('Renk').getAttribute('aria-label')).toBe('Renk filtresi, 1 seçili');
    });

    it('joins a second color with "or"', async () => {
      const { router, rowNames, pick } = await open('/?renk=yapilacak');
      await pick('Renk', 'Önemli');
      expect(router.url).toBe('/?renk=yapilacak,onemli');
      expect(rowNames()).toEqual(['Ünal Bey 01', 'Telefon']);
    });

    it('filters by "Etiketsiz" from the Etiket filter menu', async () => {
      const { router, rowNames, pick } = await open('/');
      await pick('Etiket', 'Etiketsiz');
      expect(router.url).toBe('/?etiket=yok');
      expect(rowNames()).toEqual(['Toplantı', 'Telefon']);
    });

    it('replaces the history entry instead of adding one per filter change', async () => {
      const { pick, router } = await open('/');
      const navigate = vi.spyOn(router, 'navigate');

      await pick('Renk', 'Önemli');

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate.mock.calls[0][1]).toMatchObject({ replaceUrl: true });
    });

    it('still requests the whole list, filtering and sorting happen on the client', async () => {
      await RouterTestingHarness.create('/?renk=onemli&etiket=unal&q=ünal&sira=isim&sayfa=2');
      const list = http.expectOne('/api/transcripts');
      expect(list.request.urlWithParams).toBe('/api/transcripts');
      list.flush([]);
      flushCatalog();
    });

    it('remembers its address, so the recording page can lead back to this very list', async () => {
      await open('/?renk=onemli&sira=eski');
      expect(TestBed.inject(ListReturn).url()).toBe('/?renk=onemli&sira=eski');
    });

    describe('manage dialog', () => {
      /** Lets the dialog's animation frames run. Not whenStable(): an open request would keep it waiting. */
      const settle = async (harness: { fixture: { detectChanges(): void } }) => {
        await new Promise<void>((resolve) => setTimeout(resolve, 100));
        harness.fixture.detectChanges();
      };

      it('opens from above the table, reloads the list once it is closed, and gives focus back to its button', async () => {
        const { harness, button } = await open('/');
        const opener = button('Renkleri ve etiketleri yönet')!;
        opener.focus();

        opener.click();
        await settle(harness);
        // Opening asks for the recordings once, for the counts; the dialog is on screen.
        http.expectOne('/api/transcripts').flush(RECORDS);
        expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();

        document.body.querySelector<HTMLElement>('.p-dialog-close-button')!.click();
        await settle(harness);
        await settle(harness);

        http.expectOne('/api/transcripts').flush(RECORDS);
        await vi.waitFor(() => expect(document.activeElement).toBe(opener));
      });

      it('closes with Escape from the field that has focus when it opens, and gives focus back to its button', async () => {
        const { harness, button } = await open('/');
        const opener = button('Renkleri ve etiketleri yönet')!;
        opener.focus();
        opener.click();
        await settle(harness);
        http.expectOne('/api/transcripts').flush(RECORDS);
        await settle(harness);

        // PrimeNG puts focus in the first name field; nothing typed there, so Escape belongs to the dialog.
        const field = document.body.querySelector<HTMLInputElement>('[role="dialog"] input[aria-label="Renk adı"]')!;
        field.focus();
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, which: 27, bubbles: true }));
        await settle(harness);
        await settle(harness);

        expect(document.body.querySelector('[role="dialog"]')).toBeNull();
        http.expectOne('/api/transcripts').flush(RECORDS);
        await vi.waitFor(() => expect(document.activeElement).toBe(opener));
      });
    });

    describe('sorting', () => {
      it('sorts by the URL, and shows it on the header', async () => {
        const { rowNames, header } = await open('/?sira=eski');
        expect(rowNames()).toEqual(['Telefon', 'Toplantı', 'Ünal Bey 01']);
        expect(header('Tarih').getAttribute('aria-sort')).toBe('ascending');
        expect(header('Ad').getAttribute('aria-sort')).toBe('none');
      });

      it('is newest first by default', async () => {
        const { header } = await open('/');
        expect(header('Tarih').getAttribute('aria-sort')).toBe('descending');
      });

      it('sorts by name from the Ad header, then the other way round', async () => {
        const { header, router, rowNames, settle } = await open('/');

        header('Ad').click();
        await settle();
        expect(router.url).toBe('/?sira=isim');
        expect(rowNames()).toEqual(['Telefon', 'Toplantı', 'Ünal Bey 01']);
        expect(header('Ad').getAttribute('aria-sort')).toBe('ascending');

        header('Ad').click();
        await settle();
        expect(router.url).toBe('/?sira=isim-ters');
        expect(rowNames()).toEqual(['Ünal Bey 01', 'Toplantı', 'Telefon']);
        expect(header('Ad').getAttribute('aria-sort')).toBe('descending');
      });

      it('turns the date order round from the Tarih header', async () => {
        const { header, router, settle } = await open('/');
        header('Tarih').click();
        await settle();
        expect(router.url).toBe('/?sira=eski');
      });

      it('follows an outside change of the sort without writing one of its own', async () => {
        const { router, header, settle, rowNames } = await open('/?sira=isim');
        const navigate = vi.spyOn(router, 'navigate');
        await router.navigateByUrl('/?sira=yeni');
        await settle();
        expect(navigate).toHaveBeenCalledTimes(0);
        expect(header('Tarih').getAttribute('aria-sort')).toBe('descending');
        expect(rowNames()).toEqual(['Ünal Bey 01', 'Toplantı', 'Telefon']);
      });
    });

    describe('paging', () => {
      /** 30 recordings, "Kayıt 1" the newest. */
      const MANY = Array.from({ length: 30 }, (_, i) =>
        summary('ready', { id: `k${i + 1}`, name: `Kayıt ${i + 1}`, createdAt: new Date(Date.UTC(2026, 9, 28, 12) - i * 3_600_000).toISOString() }),
      );

      it('shows 25 rows a page, and the next page from the paginator', async () => {
        const { rowNames, el, router, settle } = await open('/', MANY);
        expect(rowNames()).toHaveLength(25);
        expect(el.querySelector('.p-paginator-current')!.textContent).toContain('1–25 / 30');

        el.querySelector<HTMLButtonElement>('.p-paginator-next')!.click();
        await settle();

        expect(router.url).toBe('/?sayfa=2');
        expect(rowNames()).toEqual(['Kayıt 26', 'Kayıt 27', 'Kayıt 28', 'Kayıt 29', 'Kayıt 30']);
      });

      it('brings the table back into view from its first row when the paginator, under the rows, changes the page', async () => {
        const { el, settle } = await open('/', MANY);
        const table = el.querySelector<HTMLElement>('p-table')!;
        const scrollIntoView = vi.fn();
        table.scrollIntoView = scrollIntoView;
        // The window is scrolled past the table's top, as it is after a click on the paginator at the bottom of 25 rows.
        const top = vi.spyOn(table, 'getBoundingClientRect').mockReturnValue({ top: -400 } as DOMRect);

        el.querySelector<HTMLButtonElement>('.p-paginator-next')!.click();
        await settle();
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });

        // Nothing to do when the table's top is in view anyway.
        scrollIntoView.mockClear();
        top.mockReturnValue({ top: 20 } as DOMRect);
        el.querySelector<HTMLButtonElement>('.p-paginator-prev')!.click();
        await settle();
        expect(scrollIntoView).not.toHaveBeenCalled();
      });

      it('opens the page in the URL', async () => {
        expect((await open('/?sayfa=2', MANY)).rowNames()).toEqual(['Kayıt 26', 'Kayıt 27', 'Kayıt 28', 'Kayıt 29', 'Kayıt 30']);
      });

      it('takes the page size from the URL', async () => {
        expect((await open('/?satir=50', MANY)).rowNames()).toHaveLength(30);
      });

      it('falls back to 25 rows for a page size that is not on offer', async () => {
        expect((await open('/?satir=10', MANY)).rowNames()).toHaveLength(25);
      });

      it('offers 25 and 50 rows a page, and keeps the choice in the URL', async () => {
        const { el, settle, router, rowNames } = await open('/', MANY);
        el.querySelector<HTMLElement>('.p-paginator p-select [role="combobox"]')!.click();
        await settle();
        const options = Array.from(document.body.querySelectorAll<HTMLElement>('.p-select-overlay li[role="option"]'));
        expect(options.map((o) => o.textContent!.trim())).toEqual(['25', '50']);

        options.find((o) => o.textContent!.trim() === '50')!.click();
        await settle();

        expect(router.url).toBe('/?satir=50');
        expect(rowNames()).toHaveLength(30);
      });

      it('goes back to the first page when the filter changes', async () => {
        const { pick, router } = await open('/?sayfa=2', [...MANY, { ...MANY[0], id: 'renkli', name: 'Renkli', colorId: 'onemli' }]);
        await pick('Renk', 'Önemli');
        expect(router.url).toBe('/?renk=onemli');
      });

      it('shows the last page for a page past the end', async () => {
        expect((await open('/?sayfa=9', MANY)).rowNames()).toEqual(['Kayıt 26', 'Kayıt 27', 'Kayıt 28', 'Kayıt 29', 'Kayıt 30']);
      });

      it('keeps the selection on other pages and counts it in the bar', async () => {
        const { el, router, settle } = await open('/', MANY);
        el.querySelector<HTMLInputElement>('p-checkbox input[aria-label="Kayıt 1 kaydını seç"]')!.click();
        await settle();

        await router.navigateByUrl('/?sayfa=2');
        await settle();
        el.querySelector<HTMLInputElement>('p-checkbox input[aria-label="Kayıt 30 kaydını seç"]')!.click();
        await settle();

        expect(el.querySelector('[data-count]')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('2 kayıt seçili');
      });

      it('selects every filtered recording with "Tümünü seç", on every page', async () => {
        const { el, settle } = await open('/', MANY);
        el.querySelector<HTMLInputElement>('p-checkbox[data-select-all] input')!.click();
        await settle();
        expect(el.querySelector('[data-count]')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('30 kayıt seçili');
      });

      it('pages the home page the same way, without the duration column', async () => {
        const { rowNames, el } = await open('/kisa', MANY);
        expect(rowNames()).toHaveLength(25);
        expect(el.querySelector('.p-paginator p-select')).not.toBeNull();
        expect(Array.from(el.querySelectorAll('thead th')).map((th) => th.textContent!.trim())).not.toContain('Süre');
      });
    });

    it('shows the color of a recording as text in its tone, and as a stripe along the left edge of the whole row', async () => {
      const { rows } = await open('/');
      const [first, second] = rows();

      expect(first.querySelector('[data-color-name]')!.textContent!.trim()).toBe('Önemli');
      expect(second.querySelector('[data-color-name]')).toBeNull();

      const probe = document.createElement('i');
      probe.style.color = TONES.red.hex;
      expect(first.querySelector<HTMLElement>('[data-color-name]')!.style.color).toBe(probe.style.color);
      // The stripe is drawn by the row's first cell, so it is as tall as the row.
      const stripe = first.querySelector<HTMLElement>('td[data-color-line]')!;
      expect(stripe).toBe(first.querySelector('td'));
      probe.style.boxShadow = `inset 4px 0 0 ${TONES.red.hex}`;
      expect(stripe.style.boxShadow).toBe(probe.style.boxShadow);
      expect(second.querySelector<HTMLElement>('td[data-color-line]')!.style.boxShadow).toBe('');
    });

    it('has one color menu for the whole table, not one per row', async () => {
      const many = Array.from({ length: 12 }, (_, i) => summary('ready', { id: `n${i}`, name: `Notlu ${i}`, note: `not ${i}` }));
      const { el } = await open('/', many);
      expect(el.querySelectorAll('tbody tr[data-id]')).toHaveLength(12);
      expect(el.querySelectorAll('app-color-menu')).toHaveLength(1);
      // The color menu's own popover.
      expect(el.querySelectorAll('p-popover')).toHaveLength(1);
      expect(el.querySelectorAll('tbody p-popover, tbody app-color-menu')).toHaveLength(0);
    });

    it('ignores a color that is no longer in the catalog', async () => {
      const { rows } = await open('/', [summary('ready', { id: '9', name: 'Eski', colorId: 'gone' })]);
      expect(rows()[0].querySelector<HTMLElement>('td[data-color-line]')!.style.boxShadow).toBe('');
      expect(rows()[0].querySelector('[data-color-name]')).toBeNull();
    });

    describe('row click', () => {
      it('opens the drawer from an empty part of the row', async () => {
        const { rows, router, settle } = await open('/');
        rows()[1].querySelectorAll('td')[4].click(); // the date
        await settle();
        expect(router.url).toBe('/?kayit=2');
      });

      it('does not open it from the checkbox, the color or the delete button, but does from the note icon', async () => {
        const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
        const { rows, router, settle } = await open('/');
        const row = rows()[0];
        row.querySelector<HTMLInputElement>('p-checkbox input')!.click();
        row.querySelector<HTMLButtonElement>('button[aria-label^="Rengi değiştir"]')!.click();
        row.querySelector<HTMLButtonElement>('button[aria-label$="dökümünü sil"]')!.click();
        await settle();
        expect(router.url).toBe('/');
        expect(confirm).toHaveBeenCalledTimes(1);

        row.querySelector<HTMLElement>('[data-note-icon]')!.click();
        await settle();
        expect(router.url).toBe('/?kayit=1');
      });

      it('does not open it when the click ends a text selection', async () => {
        const { rows, router, settle } = await open('/');
        const cell = rows()[1].querySelectorAll('td')[4];
        document.getSelection()!.selectAllChildren(cell);
        cell.click();
        await settle();
        document.getSelection()!.removeAllRanges();
        expect(router.url).toBe('/');
      });

      it('opens the drawer from a click on the name text', async () => {
        const { rows, router, settle } = await open('/');
        rows()[2].querySelector<HTMLElement>('[data-name]')!.click();
        await settle();
        expect(router.url).toBe('/?kayit=3');
      });

      it('can be reached with Tab and opened with Enter, which a control in the row keeps for itself', async () => {
        const { rows, router, settle } = await open('/');
        const row = rows()[1];
        expect(row.getAttribute('tabindex')).toBe('0');
        expect(row.getAttribute('role')).toBeNull();

        row.querySelector('p-checkbox input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await settle();
        expect(router.url).toBe('/');

        row.focus();
        row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await settle();
        expect(router.url).toBe('/?kayit=2');
      });

      it('shows that the row can be clicked and where focus is', async () => {
        const { rows } = await open('/');
        expect(rows()[0].className).toContain('cursor-pointer');
        expect(rows()[0].className).toContain('focus-visible:outline-primary');
      });

      it('goes straight to the recording page with "Dökümü aç"', async () => {
        const { rows, router, settle } = await open('/?renk=yapilacak');
        rows()[0].querySelector<HTMLButtonElement>('button[aria-label="Telefon dökümünü aç"]')!.click();
        await settle();
        expect(router.url).toBe('/t/3');
        expect(TestBed.inject(ListReturn).url()).toBe('/?renk=yapilacak');
      });
    });

    describe('drawer', () => {
      const drawer = () => document.body.querySelector<HTMLElement>('.p-drawer');
      const drawerButton = (label: string) =>
        Array.from(drawer()?.querySelectorAll<HTMLButtonElement>('button') ?? []).find((b) => b.textContent!.trim() === label);
      const escapeEvent = () =>
        // PrimeNG's own handlers listen for the legacy key code.
        new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, which: 27, bubbles: true } as KeyboardEventInit);
      const escape = () => document.dispatchEvent(escapeEvent());
      const count = (el: HTMLElement) => el.querySelector('[data-count]')!.textContent!.replace(/\s+/g, ' ').trim();
      /** Opens the drawer of record 2 on its address and answers its recording. */
      const openTwo = async () => {
        const opened = await open('/?kayit=2');
        await opened.settle();
        await vi.waitFor(() => expect(drawer()).not.toBeNull());
        await answerDrawer('2', 'Toplantı');
        return opened;
      };

      it('has the audio bar stick right under its header (the page keeps a gap above it, where text would show through in the drawer)', async () => {
        await openTwo();
        const article = drawer()!.querySelector('article')!;
        expect(article.classList).toContain('[--view-sticky-top:0px]');
      });

      it('shows the whole recording view, and Back closes it', async () => {
        const { rows, router, settle } = await open('/');
        rows()[1].querySelectorAll('td')[4].click();
        await settle();

        expect(router.url).toBe('/?kayit=2');
        await vi.waitFor(() => expect(drawer()).not.toBeNull());
        await answerDrawer('2', 'Toplantı');
        expect(drawer()!.querySelector('.p-drawer-header')!.textContent).toContain('Toplantı');
        // Said once: by the header, not again by the view.
        expect(drawer()!.querySelector('app-transcript-view h1')).toBeNull();
        expect(drawer()!.querySelectorAll('app-block-item').length).toBe(2);
        expect(drawer()!.querySelector('app-audio-bar')).not.toBeNull();
        expect(drawer()!.querySelector('app-organize-panel')).not.toBeNull();
        expect(drawer()!.querySelector('app-speaker-panel')).not.toBeNull();
        // The row has the delete button; the drawer is for reading and editing.
        expect(drawerButton('Sil')).toBeUndefined();

        // Back takes the drawer's entry off the address, which is what closes it.
        await router.navigateByUrl('/');
        await settle();
        await vi.waitFor(() => expect(document.body.querySelector('.p-drawer')).toBeNull());
      });

      it('is a big drawer from the right, named after the recording, with a link to its own page', async () => {
        const { harness } = await openTwo();

        // jsdom drops a width it cannot parse (min()), so what is asked of PrimeNG is what is checked.
        expect(harness.fixture.debugElement.query(By.directive(Drawer)).componentInstance.style()).toEqual({ width: 'min(94vw, 90rem)' });
        expect(drawer()!.className).toContain('p-drawer-right');
        expect(drawer()!.getAttribute('role')).toBe('dialog');
        expect(drawer()!.getAttribute('aria-modal')).toBe('true');
        expect(drawer()!.getAttribute('aria-label')).toBe('Kayıt: Toplantı');
        expect(harness.fixture.debugElement.query(By.directive(Drawer)).componentInstance.blockScroll()).toBe(true);
        const link = drawer()!.querySelector<HTMLAnchorElement>('.p-drawer-header a')!;
        expect(link.getAttribute('href')).toBe('/t/2');
        expect(link.textContent!.trim()).toBe('Tam sayfada aç');
      });

      it('says the name of the recording once, in its header', async () => {
        await openTwo();
        const named = Array.from(drawer()!.querySelectorAll('*')).filter((e) => e.children.length === 0 && e.textContent!.includes('Toplantı'));
        expect(named.map((e) => e.className)).toEqual([expect.stringContaining('truncate')]);
        expect(drawer()!.querySelector('.p-drawer-header')!.textContent).toContain('Toplantı');
        expect(drawer()!.querySelector('app-transcript-view h1')).toBeNull();
        // What the view does show under it: the facts, the save status and the downloads.
        expect(drawer()!.querySelector('app-transcript-view [data-meta]')!.textContent).toContain('2026');
        expect(drawer()!.querySelector('.p-drawer-header a')!.textContent!.trim()).toBe('Tam sayfada aç');
      });

      it('waits with a skeleton when its address is opened before the list is here, then shows the recording', async () => {
        const harness = await RouterTestingHarness.create('/?kayit=2');
        const list = http.expectOne('/api/transcripts');
        http.expectOne('/api/organizer').flush(CATALOG);
        await vi.waitFor(() => expect(drawer()).not.toBeNull());
        await vi.waitFor(() => expect(drawer()!.querySelector('app-transcript-skeleton')).not.toBeNull());

        // A named dialog already, with the way to the page, and a skeleton for the name and the body; no recording is asked for yet.
        expect(drawer()!.getAttribute('aria-label')).toBe('Kayıt yükleniyor');
        expect(drawer()!.querySelector('.p-drawer-header p-skeleton')).not.toBeNull();
        expect(drawer()!.querySelector('.p-drawer-header a')!.getAttribute('href')).toBe('/t/2');
        expect(drawer()!.querySelector('app-transcript-skeleton')!.getAttribute('aria-hidden')).toBe('true');
        expect(drawer()!.querySelector('article')!.getAttribute('aria-busy')).toBe('true');
        expect(drawer()!.querySelector('app-transcript-view')).toBeNull();
        http.expectNone((r) => r.url.startsWith('/api/transcripts/'));

        list.flush(RECORDS);
        await harness.fixture.whenStable();
        await answerDrawer('2', 'Toplantı');

        expect(drawer()!.querySelector('app-transcript-skeleton')).toBeNull();
        expect(drawer()!.getAttribute('aria-label')).toBe('Kayıt: Toplantı');
        expect(drawer()!.querySelector('.p-drawer-header')!.textContent).toContain('Toplantı');
        expect(drawer()!.querySelector('article')!.getAttribute('aria-busy')).toBeNull();
        expect(document.body.querySelectorAll('.p-drawer').length).toBe(1);
      });

      it('closes with a word, after the skeleton, when the list arrives without the recording', async () => {
        const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
        const router = TestBed.inject(Router);
        const harness = await RouterTestingHarness.create('/?kayit=silinmis');
        const list = http.expectOne('/api/transcripts');
        http.expectOne('/api/organizer').flush(CATALOG);
        await vi.waitFor(() => expect(drawer()!.querySelector('app-transcript-skeleton')).not.toBeNull());

        list.flush(RECORDS);
        await harness.fixture.whenStable();

        expect(messages).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Kayıt bulunamadı.' }));
        expect(router.url).toBe('/');
        await vi.waitFor(() => expect(document.body.querySelector('.p-drawer')).toBeNull());
      });

      it('stays closed, with the error in the page, when the list cannot be fetched', async () => {
        const harness = await RouterTestingHarness.create('/?kayit=2');
        http.expectOne('/api/transcripts').flush(null, { status: 500, statusText: 'Server Error' });
        http.expectOne('/api/organizer').flush(CATALOG);
        await harness.fixture.whenStable();

        await vi.waitFor(() => expect(document.body.querySelector('.p-drawer')).toBeNull());
        expect((harness.routeNativeElement as HTMLElement).textContent).toContain('Liste alınamadı');
        // Retrying is the table's business; the address keeps the drawer for when the list is back.
        expect(TestBed.inject(Router).url).toBe('/?kayit=2');
        // The table's retry timer is still waiting: destroying it ends that.
        harness.fixture.destroy();
      });

      it('moves focus into the drawer when it opens, onto its title rather than a button', async () => {
        await openTwo();
        await vi.waitFor(() => expect(drawer()!.contains(document.activeElement)).toBe(true));
        expect(document.activeElement!.textContent!.trim()).toBe('Toplantı');
        expect(document.activeElement!.tagName).not.toBe('BUTTON');
      });

      it('keeps Tab inside the drawer: its focus trap is on', async () => {
        await openTwo();
        // PrimeNG's focus trap puts a hidden focusable at each end of the drawer; focus reaching one is sent to the other end.
        expect(drawer()!.querySelectorAll(':scope > [data-p-hidden-focusable="true"]')).toHaveLength(2);
      });

      it('goes back in the history when closed, since opening it added an entry', async () => {
        const back = vi.spyOn(TestBed.inject(Location), 'back');
        const { rows, settle } = await open('/');
        rows()[1].querySelectorAll('td')[4].click();
        await settle();
        await vi.waitFor(() => expect(drawer()).not.toBeNull());

        drawer()!.querySelector<HTMLButtonElement>('button[aria-label="Kapat"]')!.click();
        await settle();

        expect(back).toHaveBeenCalledTimes(1);
      });

      it('replaces the address when closed after a reload, since there is no list entry behind it', async () => {
        const back = vi.spyOn(TestBed.inject(Location), 'back');
        const { router, settle } = await open('/?kayit=2');
        await settle();
        await vi.waitFor(() => expect(drawer()).not.toBeNull());

        drawer()!.querySelector<HTMLButtonElement>('button[aria-label="Kapat"]')!.click();
        await vi.waitFor(() => expect(router.url).toBe('/'));
        expect(back).not.toHaveBeenCalled();
      });

      it('opens on a reload of its address, and is not part of the address the recording page leads back to', async () => {
        const { settle } = await open('/?renk=yapilacak&kayit=3');
        await settle();
        await vi.waitFor(() => expect(drawer()).not.toBeNull());
        await answerDrawer('3', 'Telefon');
        expect(drawer()!.textContent).toContain('Telefon');
        expect(TestBed.inject(ListReturn).url()).toBe('/?renk=yapilacak');
      });

      it('closes with a word for a recording the list does not have', async () => {
        const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
        const { router, settle } = await open('/?kayit=silinmis');
        await settle();
        expect(messages).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: 'Kayıt bulunamadı.' }));
        expect(router.url).toBe('/');
        await vi.waitFor(() => expect(document.body.querySelector('.p-drawer')).toBeNull());
        http.expectNone((r) => r.url.startsWith('/api/transcripts/'));
      });

      it('shows a note saved in the drawer on its row without fetching the list again', async () => {
        const { rows, settle } = await openTwo();
        await vi.waitFor(() => expect(drawerButton('+ Not ekle')).toBeDefined());
        expect(rows()[1].querySelector('[data-note-icon]')).toBeNull();

        drawerButton('+ Not ekle')!.click();
        await settle();
        const field = drawer()!.querySelector<HTMLTextAreaElement>('textarea[aria-label="Not"]')!;
        field.value = 'Çekmeceden not';
        field.dispatchEvent(new Event('input'));
        drawerButton('Tamam')!.click();
        await settle();

        const put = await vi.waitFor(() => http.expectOne('/api/transcripts/2/organization'));
        expect(put.request.body.note).toBe('Çekmeceden not');
        put.flush(null);
        await settle();
        await settle();

        expect(rows()[1].querySelector('[data-note-icon]')!.getAttribute('aria-label')).toBe('Not: Toplantı: Çekmeceden not');
        http.expectNone('/api/transcripts');
      });

      it('shows a note on its row when the drawer is closed before the note was sent: the save that goes out as it is destroyed still reaches the list', async () => {
        const { rows, settle, router } = await openTwo();
        await vi.waitFor(() => expect(drawerButton('+ Not ekle')).toBeDefined());
        drawerButton('+ Not ekle')!.click();
        await settle();
        const field = drawer()!.querySelector<HTMLTextAreaElement>('textarea[aria-label="Not"]')!;
        field.value = 'Kapanırken giden not';
        field.dispatchEvent(new Event('input'));
        // Nothing has gone out yet (the note waits 800 ms for more typing) when the drawer is closed.
        http.expectNone('/api/transcripts/2/organization');

        await router.navigateByUrl('/');
        await settle();
        await vi.waitFor(() => expect(document.body.querySelector('.p-drawer')).toBeNull());

        const put = await vi.waitFor(() => http.expectOne('/api/transcripts/2/organization'));
        expect(put.request.body.note).toBe('Kapanırken giden not');
        put.flush(null);
        await settle();
        await settle();

        expect(rows()[1].querySelector('[data-note-icon]')!.getAttribute('aria-label')).toBe('Not: Toplantı: Kapanırken giden not');
        http.expectNone('/api/transcripts');
      });

      it('closes with Esc before the selection is let go, and gives focus back to its row', async () => {
        const { rows, el, settle, router } = await open('/');
        // jsdom's history does not travel; going back is what the router would then do.
        vi.spyOn(TestBed.inject(Location), 'back').mockImplementation(() => void router.navigateByUrl('/'));
        el.querySelector<HTMLInputElement>('p-checkbox input[aria-label="Telefon kaydını seç"]')!.click();
        await settle();
        rows()[1].querySelectorAll('td')[4].click();
        await settle();
        await vi.waitFor(() => expect(drawer()).not.toBeNull());
        await answerDrawer('2', 'Toplantı');

        escape();
        await vi.waitFor(() => expect(document.body.querySelector('.p-drawer')).toBeNull());
        await settle();

        expect(count(el)).toBe('1 kayıt seçili');
        await vi.waitFor(() => expect(document.activeElement).toBe(rows()[1]));
      });

      it('lets Esc end a block edit without closing the drawer', async () => {
        const { settle } = await openTwo();

        drawer()!.querySelector<HTMLElement>('.p-inplace-display')!.click();
        await settle();
        const editor = drawer()!.querySelector<HTMLTextAreaElement>('textarea[aria-label$="bloğunun metni"]')!;
        expect(editor).not.toBeNull();

        editor.dispatchEvent(escapeEvent());
        await settle();

        expect(drawer()!.querySelector('textarea[aria-label$="bloğunun metni"]')).toBeNull();
        expect(document.body.querySelector('.p-drawer')).not.toBeNull();
      });

      it('closes with Esc while focus is on the hidden input of a dropdown whose panel is closed (the tag picker after its panel went)', async () => {
        const { settle } = await openTwo();
        // PrimeNG's multiselect keeps focus on a hidden, not read-only input with role="combobox" once its panel is closed.
        const combobox = document.createElement('input');
        combobox.setAttribute('role', 'combobox');
        drawer()!.append(combobox);
        combobox.focus();

        combobox.dispatchEvent(escapeEvent());
        await settle();

        await vi.waitFor(() => expect(document.body.querySelector('.p-drawer')).toBeNull());
      });

      it('lets Esc close an open dropdown over the drawer without closing the drawer', async () => {
        const { settle } = await openTwo();
        // A dropdown panel PrimeNG would have opened over the drawer.
        document.body.insertAdjacentHTML('beforeend', '<div class="p-select-overlay"><ul><li>Konuşmacı 1</li></ul></div>');

        escape();
        await settle();
        expect(document.body.querySelector('.p-drawer')).not.toBeNull();

        document.body.querySelector('.p-select-overlay')!.remove();
        escape();
        await vi.waitFor(() => expect(document.body.querySelector('.p-drawer')).toBeNull());
      });

      describe('closing it by hand', () => {
        // The dimmed mask is PrimeNG's: it goes into the body and comes out, with the scroll lock, when the mask's leave animation ends.
        // A drawer that is taken off the page the moment it is closed never sees that end: the page then stayed covered and locked.
        const closers: Record<string, () => void> = {
          'its close button': () => document.body.querySelector<HTMLElement>('.p-drawer-close-button')!.click(),
          'a click on the dimmed area': () => document.body.querySelector<HTMLElement>('.p-drawer-mask')!.click(),
        };

        for (const [name, close] of Object.entries(closers)) {
          it(`leaves no mask and no scroll lock behind when it is closed with ${name}`, async () => {
            const { settle } = await openTwo();
            expect(document.body.querySelector('.p-drawer-mask')).not.toBeNull();
            expect(document.body.classList).toContain('p-overflow-hidden');

            close();
            await settle();
            // The drawer stays on the page until it has slid out; jsdom has no animation to wait for, so its end is told here.
            expect(document.body.querySelector('app-recording-drawer')).not.toBeNull();
            document.body.querySelector('.p-drawer-mask')?.dispatchEvent(new Event('animationend'));

            await vi.waitFor(() => expect(document.body.querySelector('.p-drawer-mask')).toBeNull());
            expect(document.body.classList).not.toContain('p-overflow-hidden');
            expect(document.body.querySelector('.p-drawer')).toBeNull();
          });
        }
      });

      it('saves a block edit that is still waiting, and stops the audio, when it closes', async () => {
        const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
        vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false);
        const { settle, router } = await openTwo();

        drawer()!.querySelector<HTMLElement>('.p-inplace-display')!.click();
        await settle();
        const editor = drawer()!.querySelector<HTMLTextAreaElement>('textarea[aria-label$="bloğunun metni"]')!;
        editor.value = 'Düzeltilmiş';
        drawer()!.querySelector<HTMLButtonElement>('button[aria-label="Değişikliği onayla"]')!.click();
        await settle();

        await router.navigateByUrl('/');
        await settle();

        const put = http.expectOne('/api/transcripts/2/document');
        expect(put.request.body.blocks).toEqual([{ id: 'b00001', speakerKey: 'S1', text: 'Düzeltilmiş' }]);
        put.flush(null);
        expect(pause).toHaveBeenCalled();
      });

      it("does not let the table's Esc let go of the selection while the drawer is open", async () => {
        const { el, settle } = await openTwo();
        el.querySelector<HTMLInputElement>('p-checkbox input[aria-label="Telefon kaydını seç"]')!.click();
        await settle();

        // Nothing but the table's own handler is asked: the drawer's gets no say in a text field.
        const field = document.createElement('input');
        document.body.appendChild(field);
        field.dispatchEvent(escapeEvent());
        field.remove();
        await settle();
        expect(count(el)).toBe('1 kayıt seçili');

        // Nothing is open over the drawer: Esc closes it, and the selection still stays.
        escape();
        await vi.waitFor(() => expect(document.body.querySelector('.p-drawer')).toBeNull());
        expect(count(el)).toBe('1 kayıt seçili');
      });
    });

    it('fetches the list again with "Yenile", showing that it is busy', async () => {
      const { button, settle, rowNames, harness } = await open('/');
      const refresh = button('Yenile')!;

      refresh.click();
      harness.fixture.detectChanges();
      // whenStable would wait for the request itself.
      expect(refresh.closest('p-button')!.querySelector('.p-button-loading-icon, [data-p-icon="spinner"], .pi-spin')).not.toBeNull();

      await vi.waitFor(() => http.expectOne('/api/transcripts')).then((r) => r.flush([...RECORDS, summary('ready', { id: '4', name: 'Başka yerden', createdAt: '2026-10-21T10:00:00+03:00' })]));
      await settle();
      expect(rowNames()[0]).toBe('Başka yerden');
      expect(refresh.closest('p-button')!.querySelector('.pi-spin')).toBeNull();
    });

    it('shows tags as gray "#" tags in the order the recording carries them, skipping deleted ones', async () => {
      const catalog = { ...CATALOG, tags: [...CATALOG.tags, { id: 'adil', name: 'Adil Bey' }] };
      const { rows } = await open('/', [summary('ready', { id: '9', tagIds: ['unal', 'gone', 'adil'] })], catalog);
      const tags = Array.from(rows()[0].querySelectorAll('p-tag[data-tag]'));
      expect(tags.map((t) => t.textContent!.replace(/\s+/g, ''))).toEqual(['#ÜnalBey', '#AdilBey']);
      expect(tags[0].querySelector('[aria-hidden="true"]')!.textContent).toBe('#');
    });

    it('shows the name as plain text: the row, not the name, opens the recording', async () => {
      const { rows } = await open('/');
      const nameCell = rows()[0].querySelector('[data-name]')!.closest('td')!;
      expect(nameCell.querySelector('a')).toBeNull();
      expect(rows()[0].querySelector('a')).toBeNull();
      expect(nameCell.querySelector('.sr-only')!.textContent).toContain('açmak için Enter');
    });

    describe('note', () => {
      it('shows a note icon only on recordings that have a note, named with the note itself', async () => {
        const { rows } = await open('/');
        const [withNote, withoutNote] = rows();
        const icon = withNote.querySelector<HTMLElement>('[data-note-icon]')!;
        expect(icon.getAttribute('aria-label')).toBe('Not: Ünal Bey 01: Teklifi gönder');
        expect(icon.getAttribute('role')).toBe('img');
        expect(icon.getAttribute('tabindex')).toBe('0');
        expect(withoutNote.querySelector('[data-note-icon]')).toBeNull();
      });

      it('shows the whole note in a tooltip on hover or keyboard focus, line breaks kept, however long', async () => {
        const paragraph = 'Teklifi gönder, indirimi ve teslim tarihini yaz; Ünal Bey dönüş yapacak. '.repeat(5);
        const note = [paragraph, paragraph, paragraph, paragraph, paragraph].join('\n\n').slice(0, 1500);
        expect(note.length).toBe(1500);
        const { rows, settle } = await open('/', [summary('ready', { id: 'r1', name: 'Ünal Bey 01', note })]);
        const icon = rows()[0].querySelector<HTMLElement>('[data-note-icon]')!;

        icon.dispatchEvent(new Event('focus'));
        icon.dispatchEvent(new MouseEvent('mouseenter'));
        await new Promise((resolve) => setTimeout(resolve, 250));
        await settle();

        const tooltip = await vi.waitFor(() => document.body.querySelector<HTMLElement>('.p-tooltip[role="tooltip"]')!);
        expect(tooltip.textContent).toBe(note);
        expect(tooltip.className).toContain('[&_.p-tooltip-text]:whitespace-pre-line');
        expect(tooltip.className).toContain('[&_.p-tooltip-text]:overflow-y-auto');
        // The theme's shadow token cannot hold a ring, so the ring comes from the class.
        expect(tooltip.className).toContain('[&_.p-tooltip-text]:ring-1');
        expect(tooltip.className).toContain('[&_.p-tooltip-text]:shadow-2xl');
        expect(tooltip.className).not.toContain('line-clamp');
      });

      it('has no note popover any more', async () => {
        const { el } = await open('/');
        // The only popover is the shared color menu's.
        expect(el.querySelectorAll('p-popover')).toHaveLength(1);
        expect(el.querySelector('app-color-menu p-popover')).not.toBeNull();
      });
    });

    it('says so in the table when the filter matches nothing, and clears it from there', async () => {
      const { harness, router, el, button, rowNames } = await open('/?renk=onemli&etiket=unal&q=telefon');
      expect(rowNames()).toEqual([]);
      expect(el.querySelector('p-table tbody')!.textContent).toContain('Bu filtreyle kayıt yok');
      // The summary line would repeat the same button; only one is shown.
      expect(Array.from(el.querySelectorAll('button')).filter((b) => b.textContent!.trim() === 'Filtreleri temizle')).toHaveLength(1);

      button('Filtreleri temizle')!.click();
      await harness.fixture.whenStable();

      expect(router.url).toBe('/');
      expect(rowNames()).toEqual(['Ünal Bey 01', 'Toplantı', 'Telefon']);
      expect(el.textContent).not.toContain('Bu filtreyle kayıt yok');
    });

    it('keeps the filters when the filter matches nothing', async () => {
      const { funnel } = await open('/?q=yok-böyle-bir-şey');
      expect(funnel('Renk')).not.toBeNull();
    });

    it('ignores a color that no longer exists: nothing is filtered and no summary line is shown', async () => {
      const { el, rowNames } = await open('/?renk=silinmis');
      expect(rowNames()).toEqual(['Ünal Bey 01', 'Toplantı', 'Telefon']);
      expect(el.textContent).not.toContain('tanesi gösteriliyor');
      expect(el.textContent).not.toContain('Filtreleri temizle');
    });

    describe('delete', () => {
      it('asks first, and gives focus back to the delete button when it is cancelled', async () => {
        const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
        const { rows } = await open('/');
        const remove = rows()[2].querySelector<HTMLButtonElement>('button[aria-label="Telefon dökümünü sil"]')!;
        remove.focus();
        remove.click();

        const options = confirm.mock.calls[0][0];
        expect(options.message).toBe('"Telefon" ve ses kaydı kalıcı olarak silinecek.');
        (document.activeElement as HTMLElement).blur();
        options.reject!();

        expect(document.activeElement).toBe(remove);
        http.expectNone('/api/transcripts/3');
      });

      it('deletes after the question and reloads', async () => {
        const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
        const { rows, settle, rowNames } = await open('/');
        rows()[2].querySelector<HTMLButtonElement>('button[aria-label="Telefon dökümünü sil"]')!.click();

        const done = confirm.mock.calls[0][0].accept!() as unknown as Promise<void>;
        const req = http.expectOne('/api/transcripts/3');
        expect(req.request.method).toBe('DELETE');
        req.flush(null);
        await done;
        await vi.waitFor(() => http.expectOne('/api/transcripts').flush(RECORDS.slice(0, 2)));
        await settle();
        expect(rowNames()).toEqual(['Ünal Bey 01', 'Toplantı']);
      });

      it('shows the delete button of the row as busy while the request is on its way, and takes the row away at once when it is through', async () => {
        const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
        const { rows, rowNames, settle, harness } = await open('/');
        const trash = (row: HTMLElement) => row.querySelector<HTMLButtonElement>('button[aria-label$="dökümünü sil"]')!;
        rows()[2].querySelector<HTMLButtonElement>('button[aria-label="Telefon dökümünü sil"]')!.click();
        expect(trash(rows()[2]).querySelector('.p-button-loading-icon')).toBeNull();

        const done = confirm.mock.calls[0][0].accept!() as unknown as Promise<void>;
        harness.fixture.detectChanges();
        expect(trash(rows()[2]).querySelector('.p-button-loading-icon')).not.toBeNull();
        expect(trash(rows()[2]).disabled).toBe(true);
        // Only that one.
        expect(trash(rows()[0]).querySelector('.p-button-loading-icon')).toBeNull();

        http.expectOne('/api/transcripts/3').flush(null);
        await done;
        harness.fixture.detectChanges();
        // Gone before the list is fetched again.
        expect(rowNames()).toEqual(['Ünal Bey 01', 'Toplantı']);
        await vi.waitFor(() => http.expectOne('/api/transcripts').flush(RECORDS.slice(0, 2)));
        await settle();
      });

      it('takes the busy state off the delete button, and gives it focus back, when the request fails', async () => {
        const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
        const { rows, harness } = await open('/');
        const trash = () => rows()[2].querySelector<HTMLButtonElement>('button[aria-label="Telefon dökümünü sil"]')!;
        trash().focus();
        trash().click();

        const done = confirm.mock.calls[0][0].accept!() as unknown as Promise<void>;
        harness.fixture.detectChanges();
        http.expectOne('/api/transcripts/3').flush(null, { status: 500, statusText: 'Server Error' });
        await done;
        harness.fixture.detectChanges();

        expect(trash().querySelector('.p-button-loading-icon')).toBeNull();
        expect(trash().disabled).toBe(false);
        await vi.waitFor(() => expect(document.activeElement).toBe(trash()));
        expect(rows().length).toBe(3);
      });

      it('cannot delete a recording that is still being processed', async () => {
        const { rows } = await open('/', [summary('transcribing', { id: 'r1', name: 'Ünal Bey 01' })]);
        expect(rows()[0].querySelector<HTMLButtonElement>('button[aria-label="Ünal Bey 01 dökümünü sil"]')!.disabled).toBe(true);
      });
    });

    describe('quick color', () => {
      const BULK = '/api/transcripts/organization/bulk';
      const bulkBody = (colorId: string | null, ids: string[]) => ({ ids, setColor: true, colorId, addTagIds: [], removeTagIds: [] });
      type Setter = { setColor(ids: string[], colorId: string | null): Promise<void> };

      /** Opens the table, clicks a row's color button and picks a menu entry; the POST is left for the test to answer. */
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

      /** After a change the table asks for the recordings again. */
      const flushReload = async (page: { harness: RouterTestingHarness }, items: TranscriptSummary[] = RECORDS) => {
        await vi.waitFor(() => http.expectOne('/api/transcripts').flush(items));
        await page.harness.fixture.whenStable();
      };

      const toastText = (el: HTMLElement) => el.querySelector('[aria-live="polite"]:not(span)')!.textContent!.replace(/\s+/g, ' ');

      it('labels each color button with the color of its recording, or says there is none', async () => {
        const { rows } = await open('/');
        const labels = rows().map((r) => r.querySelector('button[aria-label^="Rengi değiştir"]')!.getAttribute('aria-label'));
        expect(labels).toEqual(['Rengi değiştir: Önemli', 'Rengi değiştir: Renk yok', 'Rengi değiştir: Yapılacak']);
      });

      it('keeps the color button outside the link to the recording', async () => {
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
        const list = page.harness.fixture.debugElement.query(By.directive(RecordingsTable)).componentInstance as Setter;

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
        const list = page.harness.fixture.debugElement.query(By.directive(RecordingsTable)).componentInstance as Setter;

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
      type Internals = {
        selection: { toggle(id: string): void };
        list: { reload(): void };
        changeTag(tagId: string, add: boolean): Promise<void>;
        setColor(ids: string[], colorId: string | null, busy?: 'color' | 'tag' | 'delete' | null): Promise<void>;
      };

      async function openList(url = '/', items = RECORDS) {
        const page = await open(url, items);
        const tick = (name: string) => page.el.querySelector<HTMLInputElement>(`p-checkbox input[aria-label="${name} kaydını seç"]`)!;
        const selectAll = () => page.el.querySelector<HTMLInputElement>('p-checkbox[data-select-all] input')!;
        const count = () => page.el.querySelector('[data-count]')?.textContent!.replace(/\s+/g, ' ').trim() ?? null;
        const list = () => page.harness.fixture.debugElement.query(By.directive(RecordingsTable)).componentInstance as Internals;
        const select = async (...names: string[]) => {
          names.forEach((n) => tick(n).click());
          await page.settle();
        };
        const flushReload = async (next: TranscriptSummary[] = items) => {
          await vi.waitFor(() => http.expectOne('/api/transcripts').flush(next));
          await page.settle();
        };
        const menuEntries = (selector: string) => Array.from(document.body.querySelectorAll<HTMLElement>(selector));
        const entry = (selector: string, label: string) => menuEntries(selector).find((b) => (b.closest('label') ?? b).textContent!.trim() === label)!;
        const press = (key: string, init: KeyboardEventInit = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
        return { ...page, tick, selectAll, count, list, select, flushReload, menuEntries, entry, press };
      }

      const toastText = (el: HTMLElement) => el.querySelector('[aria-live="polite"]:not(span)')!.textContent!.replace(/\s+/g, ' ');

      it('shows the bar only while something is selected, and counts the selected ones', async () => {
        const page = await openList();
        expect(page.count()).toBeNull();

        await page.select('Ünal Bey 01', 'Telefon');

        expect(page.count()).toBe('2 kayıt seçili');
        expect(page.el.querySelector('[role="status"]')!.textContent).toContain('2 kayıt seçili');
        expect(page.tick('Ünal Bey 01').checked).toBe(true);
        expect(page.tick('Toplantı').checked).toBe(false);
      });

      it('has a checkbox on every row, outside the link, and marks the selected rows', async () => {
        const page = await openList();
        expect(page.rows().every((r) => r.querySelector('p-checkbox input[type="checkbox"]'))).toBe(true);
        expect(page.tick('Toplantı').closest('a')).toBeNull();
        await page.select('Telefon');
        expect(page.rows().map((r) => r.hasAttribute('data-selected'))).toEqual([false, false, true]);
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
        expect(page.tick('Telefon').checked).toBe(true);
      });

      it('says how many of the selected ones the filter hides, and still acts on them', async () => {
        const page = await openList();
        await page.select('Ünal Bey 01', 'Telefon');

        await page.pick('Renk', 'Önemli');
        expect(page.rowNames()).toEqual(['Ünal Bey 01']);
        expect(page.count()).toBe('2 kayıt seçili (1 tanesi gizli)');
        document.body.querySelectorAll('.p-datatable-filter-overlay').forEach((e) => e.remove());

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
          expect(page.selectAll().getAttribute('aria-label')).toBe('Tümünü seç');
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

        it('clears the selection with the app shell\'s closed confirm dialog in the page', async () => {
          const page = await openList('/kabuk');
          expect(document.body.querySelector('p-confirmdialog')).not.toBeNull();
          await page.select('Ünal Bey 01');
          page.press('Escape');
          await page.settle();
          expect(page.count()).toBeNull();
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
          await openList();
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

        it('clears the selection with focus on the hidden input of a closed dropdown, like the page size select', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01');
          const combobox = document.createElement('input');
          combobox.setAttribute('role', 'combobox');
          page.el.append(combobox);
          combobox.focus();
          combobox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await page.settle();
          expect(page.count()).toBeNull();
        });

        it('leaves the selection while a column filter menu is open', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01');
          await page.openFilter('Renk');
          page.press('Escape');
          await page.settle();
          expect(page.count()).toBe('1 kayıt seçili');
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

      describe('busy buttons', () => {
        const loading = (page: Awaited<ReturnType<typeof openList>>, label: string) => page.button(label)!.querySelector('.p-button-loading-icon') !== null;
        const off = (page: Awaited<ReturnType<typeof openList>>, label: string) => page.button(label)!.disabled;

        it('shows "Renk" as busy while the color request is on its way, and the other actions wait', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı');
          expect(loading(page, 'Renk')).toBe(false);
          expect(off(page, 'Etiket')).toBe(false);

          const done = page.list().setColor(['1', '2'], 'yapildi', 'color');
          page.harness.fixture.detectChanges();
          expect(loading(page, 'Renk')).toBe(true);
          expect(off(page, 'Renk')).toBe(true);
          expect(loading(page, 'Etiket')).toBe(false);
          expect(off(page, 'Etiket')).toBe(true);
          expect(off(page, 'Sil')).toBe(true);
          // Letting go of the selection is not one of the actions.
          expect(off(page, 'Seçimi bırak')).toBe(false);

          http.expectOne(BULK).flush({ updated: ['1', '2'], notFound: [], failed: [] });
          await done;
          page.harness.fixture.detectChanges();
          expect(loading(page, 'Renk')).toBe(false);
          expect(off(page, 'Etiket')).toBe(false);
          expect(off(page, 'Sil')).toBe(false);
          await page.flushReload();
        });

        it('is not set by a color picked on a row: that is not a bar action', async () => {
          const page = await openList();
          await page.select('Telefon');

          const done = page.list().setColor(['1'], 'yapildi');
          page.harness.fixture.detectChanges();
          expect(loading(page, 'Renk')).toBe(false);
          http.expectOne(BULK).flush({ updated: ['1'], notFound: [], failed: [] });
          await done;
          await page.flushReload();
        });

        it('takes the busy state off, and keeps focus on the button, when the color request fails', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01');
          page.button('Renk')!.focus();

          const done = page.list().setColor(['1'], 'yapildi', 'color');
          page.harness.fixture.detectChanges();
          http.expectOne(BULK).flush(null, { status: 500, statusText: 'Server Error' });
          await done;
          page.harness.fixture.detectChanges();

          expect(loading(page, 'Renk')).toBe(false);
          expect(off(page, 'Renk')).toBe(false);
          await vi.waitFor(() => expect(document.activeElement).toBe(page.button('Renk')));
        });

        it('shows "Etiket" as busy while the tag request is on its way', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı');

          // The tag is on Ünal Bey 01 only: one recording to take it from.
          const done = page.list().changeTag('unal', false);
          page.harness.fixture.detectChanges();
          expect(loading(page, 'Etiket')).toBe(true);
          expect(off(page, 'Renk')).toBe(true);
          expect(off(page, 'Sil')).toBe(true);

          http.expectOne(BULK).flush({ updated: ['1'], notFound: [], failed: [] });
          await done;
          page.harness.fixture.detectChanges();
          expect(loading(page, 'Etiket')).toBe(false);
          expect(off(page, 'Renk')).toBe(false);
          await page.flushReload();
        });

        it('shows "Sil" as busy while the delete request is on its way', async () => {
          const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı');
          page.button('Sil')!.click();
          await page.settle();

          const done = confirm.mock.calls[0][0].accept!() as unknown as Promise<void>;
          page.harness.fixture.detectChanges();
          expect(loading(page, 'Sil')).toBe(true);
          expect(off(page, 'Renk')).toBe(true);
          expect(off(page, 'Etiket')).toBe(true);

          http.expectOne(DELETE).flush({ deleted: ['1', '2'], skipped: [], notFound: [], failed: [] });
          await done;
          await page.flushReload([RECORDS[2]]);
          expect(page.count()).toBeNull();
        });

        it('takes the busy state off "Sil", and gives it focus, when the delete request fails', async () => {
          const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
          const page = await openList();
          await page.select('Ünal Bey 01');
          page.button('Sil')!.focus();
          page.button('Sil')!.click();
          await page.settle();

          const done = confirm.mock.calls[0][0].accept!() as unknown as Promise<void>;
          page.harness.fixture.detectChanges();
          http.expectOne(DELETE).flush(null, { status: 500, statusText: 'Server Error' });
          await done;
          page.harness.fixture.detectChanges();

          expect(loading(page, 'Sil')).toBe(false);
          await vi.waitFor(() => expect(document.activeElement).toBe(page.button('Sil')));
        });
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

        const typeNewTag = async (page: Awaited<ReturnType<typeof openList>>, name: string) => {
          const search = document.body.querySelector<HTMLInputElement>('input[aria-label="Etiket ara ya da oluştur"]')!;
          search.value = name;
          search.dispatchEvent(new Event('input', { bubbles: true }));
          await page.settle();
          page.entry('button', `+ "${name}" etiketini oluştur ve ekle`).click();
        };

        it('creates a new tag and then adds it to all of them', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01', 'Toplantı');
          await openTags(page);
          await typeNewTag(page, 'Fatura');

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
          await typeNewTag(page, 'Fatura');

          const created = await vi.waitFor(() => http.expectOne('/api/organizer/tags'));
          created.flush({ detail: 'En fazla 200 etiket olabilir.' }, { status: 409, statusText: 'Conflict' });
          await vi.waitFor(() =>
            expect(messages).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Etiket oluşturulamadı', detail: 'En fazla 200 etiket olabilir.' })),
          );
          http.expectNone(BULK);
        });

        it('says the tag was created when only the list could not be fetched again afterwards', async () => {
          const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
          const page = await openList();
          await page.select('Toplantı');
          await openTags(page);
          await typeNewTag(page, 'Fatura');

          (await vi.waitFor(() => http.expectOne('/api/organizer/tags'))).flush({ id: 'fatura', name: 'Fatura' });
          (await vi.waitFor(() => http.expectOne('/api/organizer'))).flush(null, { status: 500, statusText: 'Server Error' });

          await vi.waitFor(() =>
            expect(messages).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', detail: 'Etiket oluşturuldu, ancak liste yenilenemedi.' })),
          );
          expect(messages).not.toHaveBeenCalledWith(expect.objectContaining({ summary: 'Etiket oluşturulamadı' }));
          http.expectNone(BULK);
        });
      });

      describe('delete', () => {
        /** Clicks Sil, which only asks; returns what was asked and a way to say yes. */
        async function ask(page: Awaited<ReturnType<typeof openList>>) {
          const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
          page.button('Sil')!.focus();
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

        it('gives focus back to "Sil" when the question is cancelled', async () => {
          const page = await openList();
          await page.select('Ünal Bey 01');
          const { options } = await ask(page);
          (document.activeElement as HTMLElement).blur();
          options.reject!();
          expect(document.activeElement).toBe(page.button('Sil'));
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
          expect(document.activeElement).toBe(page.selectAll());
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

        it('keeps the selection, shows an error and gives focus back to "Sil" when the request fails', async () => {
          const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
          const page = await openList();
          await page.select('Ünal Bey 01');
          const { accept } = await ask(page);
          (document.activeElement as HTMLElement).blur();

          const done = accept();
          http.expectOne(DELETE).flush(null, { status: 500, statusText: 'Server Error' });
          await done;

          expect(messages).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Silinemedi' }));
          expect(page.count()).toBe('1 kayıt seçili');
          // "Sil" was busy, so off, until the next render: focus goes back to it then.
          await vi.waitFor(() => expect(document.activeElement).toBe(page.button('Sil')));
        });
      });

      describe('when the table is gone before a request comes back', () => {
        async function createList() {
          const fixture = TestBed.createComponent(RecordingsTable);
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

    it('has no table and no filters before there is any recording', async () => {
      const { el } = await open('/', []);
      expect(el.textContent).toContain('Henüz döküm yok');
      expect(el.querySelector('p-table')).toBeNull();
      expect(el.querySelector('button[aria-label^="Renk filtresi"]')).toBeNull();
    });
  });
});

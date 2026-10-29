import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { OrganizerCatalog, TranscriptSummary } from '@core/api/models';
import { TONES } from '@core/organizer/tones';
import { ConfirmationService, MessageService } from 'primeng/api';
import { summary } from '../../testing/fixtures';
import { HistoryList } from './history-list';

const CATALOG: OrganizerCatalog = {
  colors: [
    { id: 'onemli', name: 'Önemli', tone: 'red' },
    { id: 'yapilacak', name: 'Yapılacak', tone: 'yellow' },
  ],
  tags: [{ id: 'unal', name: 'Ünal Bey' }],
};

describe('HistoryList', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '', component: HistoryList }]),
        MessageService,
        ConfirmationService,
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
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

    it('has no filter bar before there is any recording', async () => {
      const { el } = await open('/', []);
      expect(el.textContent).toContain('Henüz döküm yok');
      expect(el.querySelector('button[aria-pressed]')).toBeNull();
    });
  });
});

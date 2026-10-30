import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { OrganizationEvents } from '@core/organizer/organization-events';
import { summary } from '../../testing/fixtures';
import { OrganizationDraft } from './organization-draft';

const URL = '/api/transcripts/abc/organization';

describe('OrganizationDraft', () => {
  let draft: OrganizationDraft;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), OrganizationDraft] });
    draft = TestBed.inject(OrganizationDraft);
    http = TestBed.inject(HttpTestingController);
    draft.init('abc', summary('ready', { colorId: 'onemli', tagIds: ['unal'], note: 'ilk' }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('takes its value from the first init', () => {
    expect(draft.value()).toEqual({ colorId: 'onemli', tagIds: ['unal'], note: 'ilk' });
    expect(draft.saveState()).toBe('idle');
  });

  it('sends the note once, 800 ms after the last change, as the full body', async () => {
    draft.setNote('a');
    vi.advanceTimersByTime(799);
    http.expectNone(URL);

    draft.setNote('ab');
    vi.advanceTimersByTime(799);
    http.expectNone(URL);
    expect(draft.saveState()).toBe('pending');

    vi.advanceTimersByTime(1);
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ colorId: 'onemli', tagIds: ['unal'], note: 'ab' });
    expect(draft.saveState()).toBe('saving');

    req.flush(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(draft.saveState()).toBe('saved');
    http.verify();
  });

  it('a later init for the same recording (a poll) never overwrites what the user typed', () => {
    draft.setNote('yazıyorum');

    draft.init('abc', summary('transcribing', { colorId: null, tagIds: [], note: 'sunucudaki' }));

    expect(draft.value()).toEqual({ colorId: 'onemli', tagIds: ['unal'], note: 'yazıyorum' });
    expect(draft.saveState()).toBe('pending');
  });

  it('a later init does not overwrite after the save either', async () => {
    draft.setColor(null);
    http.expectOne(URL).flush(null);
    await vi.advanceTimersByTimeAsync(0);

    draft.init('abc', summary('ready', { colorId: 'onemli' }));

    expect(draft.value().colorId).toBeNull();
  });

  it('a different id starts over from the new recording', () => {
    draft.init('xyz', summary('ready', { id: 'xyz', colorId: null, tagIds: [], note: 'başka' }));

    expect(draft.value()).toEqual({ colorId: null, tagIds: [], note: 'başka' });
  });

  it('color and tag changes are sent at once', () => {
    draft.setColor('yapildi');
    expect(http.expectOne(URL).request.body).toEqual({ colorId: 'yapildi', tagIds: ['unal'], note: 'ilk' });
  });

  it('addTag and removeTag change the tag list, and adding twice keeps one', async () => {
    draft.addTag('is');
    http.expectOne(URL).flush(null);
    await vi.advanceTimersByTimeAsync(0);
    draft.addTag('is');
    http.expectNone(URL);
    expect(draft.value().tagIds).toEqual(['unal', 'is']);

    draft.removeTag('unal');
    expect(http.expectOne(URL).request.body.tagIds).toEqual(['is']);
  });

  it('edits made while a save is in flight go out right after it, still as the full body', async () => {
    draft.setColor('yapildi');
    const first = http.expectOne(URL);

    draft.addTag('is');
    http.expectNone(URL);

    first.flush(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(http.expectOne(URL).request.body).toEqual({ colorId: 'yapildi', tagIds: ['unal', 'is'], note: 'ilk' });
  });

  it('a failed save shows the error and tries again after 5000 ms', async () => {
    const saved = TestBed.inject(OrganizationEvents).saved;
    draft.setNote('x');
    vi.advanceTimersByTime(800);
    http.expectOne(URL).flush(null, { status: 500, statusText: 'Server Error' });
    await vi.advanceTimersByTimeAsync(0);
    expect(draft.saveState()).toBe('error');
    // Only a save that went through tells the lists.
    expect(saved()).toBe(0);
    expect(draft.hasUnsavedChanges()).toBe(true);

    vi.advanceTimersByTime(4999);
    http.expectNone(URL);
    vi.advanceTimersByTime(1);
    const retry = http.expectOne(URL);
    expect(retry.request.body.note).toBe('x');

    retry.flush(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(draft.saveState()).toBe('saved');
    expect(draft.hasUnsavedChanges()).toBe(false);
    expect(saved()).toBe(1);
  });

  it('a refused body (400) is not retried: the error stays until the next change sends a new one', async () => {
    draft.setNote('x');
    vi.advanceTimersByTime(800);
    http.expectOne(URL).flush({ detail: 'Bilinmeyen renk.' }, { status: 400, statusText: 'Bad Request' });
    await vi.advanceTimersByTimeAsync(0);
    expect(draft.saveState()).toBe('error');

    vi.advanceTimersByTime(20000);
    http.expectNone(URL);
    expect(draft.hasUnsavedChanges()).toBe(true);

    draft.setColor(null);
    expect(http.expectOne(URL).request.body.colorId).toBeNull();
  });

  describe('against the catalog', () => {
    const ONEMLI = { id: 'onemli', name: 'Önemli', tone: 'red' as const };
    const UNAL = { id: 'unal', name: 'Ünal Bey' };
    const IS = { id: 'is', name: 'İş' };

    /** Makes the store hold this catalog, the way a load or a change in the manage dialog does. */
    async function giveCatalog(colors: (typeof ONEMLI)[], tags: (typeof UNAL)[]) {
      const reload = TestBed.inject(OrganizerCatalogStore).reload();
      http.expectOne('/api/organizer').flush({ colors, tags });
      await reload;
      TestBed.tick();
    }

    it('drops a color that was deleted, so the next save sends no color', async () => {
      await giveCatalog([ONEMLI], [UNAL]);
      expect(draft.value().colorId).toBe('onemli');

      await giveCatalog([], [UNAL]);

      expect(draft.value().colorId).toBeNull();
      draft.setNote('x');
      vi.advanceTimersByTime(800);
      expect(http.expectOne(URL).request.body).toEqual({ colorId: null, tagIds: ['unal'], note: 'x' });
    });

    it('drops a tag that was deleted, and keeps the others', async () => {
      draft.addTag('is');
      http.expectOne(URL).flush(null);
      await vi.advanceTimersByTimeAsync(0);
      await giveCatalog([ONEMLI], [UNAL, IS]);

      await giveCatalog([ONEMLI], [IS]);

      expect(draft.value().tagIds).toEqual(['is']);
    });

    it('does not touch the value before the catalog is loaded (it is empty until then)', () => {
      TestBed.tick();

      expect(draft.value()).toEqual({ colorId: 'onemli', tagIds: ['unal'], note: 'ilk' });
    });

    it('never sends an unknown color or tag, even when the change of the catalog was not seen', async () => {
      await giveCatalog([], []);
      draft.value.set({ colorId: 'onemli', tagIds: ['unal'], note: 'ilk' });

      draft.setNote('y');
      vi.advanceTimersByTime(800);

      expect(http.expectOne(URL).request.body).toEqual({ colorId: null, tagIds: [], note: 'y' });
    });
  });

  it('flushNow sends a pending note immediately', async () => {
    draft.setNote('acele');

    const done = draft.flushNow();
    const req = http.expectOne(URL);
    expect(req.request.body.note).toBe('acele');
    req.flush(null);
    await done;

    expect(draft.saveState()).toBe('saved');
    vi.advanceTimersByTime(800);
    http.expectNone(URL);
  });

  it('flushNow with nothing pending sends nothing', async () => {
    await draft.flushNow();
    http.expectNone(URL);
  });

  it('leaving the page sends a pending note', () => {
    const injector = createEnvironmentInjector([OrganizationDraft], TestBed.inject(EnvironmentInjector));
    const pageDraft = injector.get(OrganizationDraft);
    pageDraft.init('abc', summary('ready'));
    pageDraft.setNote('çıkarken');

    injector.destroy();

    expect(http.expectOne(URL).request.body).toEqual({ colorId: null, tagIds: [], note: 'çıkarken' });
  });

  it('tells the lists what was saved, for the recording it was saved for, also when the page was left before the save came back', async () => {
    const events = TestBed.inject(OrganizationEvents);
    draft.setColor('yapildi');
    http.expectOne(URL).flush(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(events.last()).toEqual({ id: 'abc', colorId: 'yapildi', tagIds: ['unal'], note: 'ilk' });

    const injector = createEnvironmentInjector([OrganizationDraft], TestBed.inject(EnvironmentInjector));
    const pageDraft = injector.get(OrganizationDraft);
    pageDraft.init('xyz', summary('ready', { id: 'xyz' }));
    pageDraft.setNote('çıkarken');
    const before = events.saved();
    injector.destroy();
    http.expectOne('/api/transcripts/xyz/organization').flush(null);
    await vi.advanceTimersByTimeAsync(0);

    expect(events.saved()).toBe(before + 1);
    expect(events.last()).toEqual({ id: 'xyz', colorId: null, tagIds: [], note: 'çıkarken' });
  });

  it('after the page is left a failed save is not retried', async () => {
    const injector = createEnvironmentInjector([OrganizationDraft], TestBed.inject(EnvironmentInjector));
    const pageDraft = injector.get(OrganizationDraft);
    pageDraft.init('abc', summary('ready'));
    pageDraft.setNote('çıkarken');

    injector.destroy();
    http.expectOne(URL).flush(null, { status: 400, statusText: 'Bad Request' });
    await vi.advanceTimersByTimeAsync(20000);

    http.expectNone(URL);
  });

  it('after the page is left, an edit waiting behind a save still gets one last attempt, without retries', async () => {
    const injector = createEnvironmentInjector([OrganizationDraft], TestBed.inject(EnvironmentInjector));
    const pageDraft = injector.get(OrganizationDraft);
    pageDraft.init('abc', summary('ready'));
    pageDraft.setColor('onemli');
    const first = http.expectOne(URL);
    pageDraft.setNote('sonra');

    injector.destroy();
    first.flush(null);
    await vi.advanceTimersByTimeAsync(0);
    const last = http.expectOne(URL);
    expect(last.request.body).toEqual({ colorId: 'onemli', tagIds: [], note: 'sonra' });
    last.flush(null, { status: 500, statusText: 'Server Error' });
    await vi.advanceTimersByTimeAsync(20000);

    http.expectNone(URL);
  });

  it('a save of the old recording that fails after another one was opened neither retries nor sends the new values', async () => {
    draft.setColor('yapildi');
    const old = http.expectOne(URL);

    draft.init('xyz', summary('ready', { id: 'xyz', colorId: 'onemli', tagIds: [], note: 'yeni' }));
    old.flush(null, { status: 500, statusText: 'Server Error' });
    await vi.advanceTimersByTimeAsync(20000);

    http.expectNone(() => true);
    expect(draft.saveState()).toBe('idle');
    expect(draft.value()).toEqual({ colorId: 'onemli', tagIds: [], note: 'yeni' });
  });

  it('a save of the old recording that succeeds after another one was opened does not mark the new one saved', async () => {
    draft.setColor('yapildi');
    const old = http.expectOne(URL);

    draft.init('xyz', summary('ready', { id: 'xyz' }));
    draft.setNote('yeni');
    old.flush(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(draft.saveState()).toBe('pending');

    await vi.advanceTimersByTimeAsync(800);
    const req = http.expectOne('/api/transcripts/xyz/organization');
    expect(req.request.body).toEqual({ colorId: null, tagIds: [], note: 'yeni' });
    req.flush(null);
  });
});

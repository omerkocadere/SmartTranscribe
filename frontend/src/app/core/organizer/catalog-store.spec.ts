import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { OrganizerCatalog } from '@core/api/models';
import { OrganizerCatalogStore } from './catalog-store';

const CATALOG: OrganizerCatalog = {
  colors: [{ id: 'c1', name: 'Önemli', tone: 'red' }],
  tags: [{ id: 't1', name: 'Ünal Bey' }],
};

describe('OrganizerCatalogStore', () => {
  let store: OrganizerCatalogStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    store = TestBed.inject(OrganizerCatalogStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  /** The reload starts a microtask after the mutation response, so wait for the GET to appear. */
  const expectReload = (): Promise<TestRequest> => vi.waitFor(() => http.expectOne({ method: 'GET', url: '/api/organizer' }));

  it('starts empty', () => {
    expect(store.catalog()).toEqual({ colors: [], tags: [] });
  });

  it('knows whether the catalog has come from the server, even when it is empty', async () => {
    expect(store.loaded()).toBe(false);

    const load = store.load();
    http.expectOne('/api/organizer').flush({ colors: [], tags: [] });
    await load;

    expect(store.loaded()).toBe(true);
  });

  it('loads once however often load() is called', async () => {
    const first = store.load();
    const second = store.load();
    expect(second).toBe(first);

    http.expectOne('/api/organizer').flush(CATALOG);
    await first;

    expect(store.catalog()).toEqual(CATALOG);
    await store.load();
    http.expectNone('/api/organizer');
  });

  it('lets load() try again after it failed', async () => {
    const failed = store.load();
    const rejected = expect(failed).rejects.toBeDefined();
    http.expectOne('/api/organizer').flush(null, { status: 500, statusText: 'Server Error' });
    await rejected;

    const again = store.load();
    http.expectOne('/api/organizer').flush(CATALOG);
    await again;
    expect(store.catalog()).toEqual(CATALOG);
  });

  it('looks colors and tags up by id', async () => {
    const loaded = store.load();
    http.expectOne('/api/organizer').flush(CATALOG);
    await loaded;

    expect(store.colorById('c1')).toEqual(CATALOG.colors[0]);
    expect(store.tagById('t1')).toEqual(CATALOG.tags[0]);
    expect(store.colorById('gone')).toBeUndefined();
    expect(store.tagById('gone')).toBeUndefined();
  });

  it('creates a tag, reloads the catalog and returns the new tag', async () => {
    const created = store.createTag('Sözleşme');

    const post = http.expectOne('/api/organizer/tags');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ name: 'Sözleşme' });
    post.flush({ id: 't2', name: 'Sözleşme' }, { status: 201, statusText: 'Created' });

    const after: OrganizerCatalog = { ...CATALOG, tags: [...CATALOG.tags, { id: 't2', name: 'Sözleşme' }] };
    (await expectReload()).flush(after);

    await expect(created).resolves.toEqual({ id: 't2', name: 'Sözleşme' });
    expect(store.catalog()).toEqual(after);
  });

  it('rejects with the server detail on a 400 and does not reload', async () => {
    const created = store.createTag('Ünal Bey');
    const rejected = expect(created).rejects.toThrow('Bu adda bir etiket zaten var.');

    http
      .expectOne('/api/organizer/tags')
      .flush({ title: 'Bad Request', status: 400, detail: 'Bu adda bir etiket zaten var.' }, { status: 400, statusText: 'Bad Request' });

    await rejected;
    expect(store.catalog()).toEqual({ colors: [], tags: [] });
  });

  it('falls back to a generic message when the error carries no detail', async () => {
    const renamed = store.renameTag('t1', 'Yeni');
    const rejected = expect(renamed).rejects.toThrow('Kaydedilemedi.');

    http.expectOne('/api/organizer/tags/t1').flush('oops', { status: 500, statusText: 'Server Error' });

    await rejected;
  });

  it.each<[string, (s: OrganizerCatalogStore) => Promise<unknown>, string, string, unknown]>([
    ['createColor', (s) => s.createColor('Mavi', 'blue'), 'POST', '/api/organizer/colors', { name: 'Mavi', tone: 'blue' }],
    ['updateColor', (s) => s.updateColor('c1', 'Acil', 'orange'), 'PUT', '/api/organizer/colors/c1', { name: 'Acil', tone: 'orange' }],
    ['reorderColors', (s) => s.reorderColors(['c2', 'c1']), 'PUT', '/api/organizer/colors/order', { ids: ['c2', 'c1'] }],
    ['deleteColor', (s) => s.deleteColor('c1'), 'DELETE', '/api/organizer/colors/c1', null],
    ['renameTag', (s) => s.renameTag('t1', 'Yeni'), 'PUT', '/api/organizer/tags/t1', { name: 'Yeni' }],
    ['deleteTag', (s) => s.deleteTag('t1'), 'DELETE', '/api/organizer/tags/t1', null],
  ])('%s calls the API and reloads', async (_name, call, method, url, body) => {
    const done = call(store);

    const req = http.expectOne(url);
    expect(req.request.method).toBe(method);
    expect(req.request.body).toEqual(body);
    if (method === 'DELETE') req.flush(null, { status: 204, statusText: 'No Content' });
    else req.flush({}, { status: 200, statusText: 'OK' });

    (await expectReload()).flush(CATALOG);
    await done;
    expect(store.catalog()).toEqual(CATALOG);
  });
});

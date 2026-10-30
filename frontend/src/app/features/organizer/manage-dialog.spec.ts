import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ColorTone, OrganizerCatalog } from '@core/api/models';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { TONES } from '@core/organizer/tones';
import { ConfirmationService, MessageService } from 'primeng/api';
import { summary } from '../../testing/fixtures';
import { ManageDialog } from './manage-dialog';

const CATALOG: OrganizerCatalog = {
  colors: [
    { id: 'onemli', name: 'Önemli', tone: 'red' },
    { id: 'yapilacak', name: 'Yapılacak', tone: 'yellow' },
    { id: 'yapildi', name: 'Yapıldı', tone: 'green' },
  ],
  tags: [
    { id: 'zeynep', name: 'Zeynep' },
    { id: 'is', name: 'İş' },
    { id: 'ali', name: 'Ali' },
  ],
};

@Component({ imports: [ManageDialog], template: '<app-manage-dialog [(visible)]="open" />' })
class Host {
  readonly open = signal(false);
}

// Each test renders the dialog with two PrimeNG tables in jsdom; on a busy machine the default 5 s is too tight.
describe('ManageDialog', { timeout: 30_000 }, () => {
  let http: HttpTestingController;
  let confirm: ConfirmationService;

  beforeEach(() => {
    vi.useFakeTimers();
    // jsdom has no matchMedia, which the PrimeNG overlay motion asks for when a dialog opens.
    vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }));
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), MessageService, ConfirmationService],
    });
    http = TestBed.inject(HttpTestingController);
    confirm = TestBed.inject(ConfirmationService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    http.verify();
  });

  /** Lets timers, microtasks and the dialog's animation frames run, then renders. */
  async function settle(fixture: ComponentFixture<unknown>) {
    await vi.advanceTimersByTimeAsync(50);
    fixture.detectChanges();
  }

  /** Opens the dialog over the catalog and answers the recordings request the dialog makes for the usage counts. */
  async function open(catalog: OrganizerCatalog = CATALOG, recordings = [summary('ready')]) {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const load = TestBed.inject(OrganizerCatalogStore).load();
    http.expectOne('/api/organizer').flush(catalog);
    await load;

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    http.expectOne('/api/transcripts').flush(recordings);
    await settle(fixture);

    const body = document.body;
    const row = (label: string) => body.querySelector<HTMLElement>(`[data-row="${label}"]`)!;
    const byLabel = (within: ParentNode, label: string) => within.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
    const button = (text: string) => Array.from(body.querySelectorAll('button')).find((b) => b.textContent!.trim() === text)!;
    const nameField = (label: string) => row(label).querySelector<HTMLInputElement>('input')!;
    return { fixture, body, row, byLabel, button, nameField };
  }

  /** A palette option is a PrimeNG toggle button (not a native button); it reports being disabled through this attribute. */
  const toneDisabled = (option: HTMLElement) => option.getAttribute('data-p-disabled') === 'true';

  /** Types into a name field and presses Enter. */
  function rename(field: HTMLInputElement, value: string) {
    field.value = value;
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  }

  /** Answers the request the dialog is expected to make; the catalog reload that follows gets `after`. */
  async function answer(fixture: ComponentFixture<unknown>, method: string, url: string, response: object | null, after?: OrganizerCatalog) {
    const req: TestRequest = http.expectOne((r) => r.method === method && r.url === url);
    req.flush(response);
    if (after) {
      await settle(fixture);
      http.expectOne('/api/organizer').flush(after);
    }
    await settle(fixture);
  }

  it('lists the colors in catalog order and the tags by name', async () => {
    const { body } = await open();

    const rows = Array.from(body.querySelectorAll<HTMLElement>('[data-row]')).map((r) => r.dataset['row']);
    expect(rows).toEqual(['Önemli', 'Yapılacak', 'Yapıldı', 'Ali', 'İş', 'Zeynep']);
    expect(body.querySelector('[role="dialog"]')!.textContent).toContain('Renkleri ve etiketleri yönet');
    expect(body.querySelector('.p-dialog-close-button')!.getAttribute('aria-label')).toBe('Kapat');
  });

  it('shows the colors and the tags as two tables named by their headings', async () => {
    const { body } = await open();
    const tables = Array.from(body.querySelectorAll<HTMLElement>('[role="dialog"] p-table table'));
    expect(tables.map((t) => body.querySelector(`#${t.getAttribute('aria-labelledby')}`)!.textContent!.trim())).toEqual(['Renkler', 'Etiketler']);
    expect(Array.from(tables[0].querySelectorAll('thead th')).map((th) => th.textContent!.trim())).toEqual(['Ad', 'Ton', 'Sıra', 'Sil']);
    expect(Array.from(tables[1].querySelectorAll('thead th')).map((th) => th.textContent!.trim())).toEqual(['Ad', 'Kayıt', 'Sil']);
  });

  it('keeps what is being typed in one row while another row is saved and the catalog reloads', async () => {
    const { fixture, nameField } = await open();
    const other = nameField('Yapılacak');
    other.value = 'Yarın';

    rename(nameField('Önemli'), 'Acil');
    await answer(fixture, 'PUT', '/api/organizer/colors/onemli', { id: 'onemli', name: 'Acil', tone: 'red' }, {
      ...CATALOG,
      colors: [{ id: 'onemli', name: 'Acil', tone: 'red' }, ...CATALOG.colors.slice(1)],
    });

    expect(nameField('Yapılacak')).toBe(other);
    expect(other.value).toBe('Yarın');
  });

  it('says when it is gone, so the opener can take focus back', async () => {
    const { fixture } = await open();
    const closed = vi.fn();
    fixture.debugElement.children[0].componentInstance.closed.subscribe(closed);

    document.body.querySelector<HTMLElement>('.p-dialog-close-button')!.click();
    await settle(fixture);
    await settle(fixture);

    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('shows how many recordings use each tag', async () => {
    const { row } = await open(CATALOG, [
      summary('ready', { id: 'a', tagIds: ['ali', 'is'] }),
      summary('ready', { id: 'b', tagIds: ['ali'] }),
    ]);

    expect(row('Ali').textContent).toContain('2 kayıtta');
    expect(row('İş').textContent).toContain('1 kayıtta');
    expect(row('Zeynep').textContent).toContain('0 kayıtta');
  });

  describe('tone palette', () => {
    it('disables a tone another color already uses', async () => {
      const { row, byLabel } = await open();

      expect(toneDisabled(byLabel(row('Yapılacak'), TONES.red.label))).toBe(true);
      expect(toneDisabled(byLabel(row('Yapılacak'), TONES.orange.label))).toBe(false);
      // Its own tone stays pressed and available.
      expect(toneDisabled(byLabel(row('Yapılacak'), TONES.yellow.label))).toBe(false);
      expect(byLabel(row('Yapılacak'), TONES.yellow.label).getAttribute('aria-pressed')).toBe('true');
    });

    it('changes the tone of a color', async () => {
      const { fixture, row, byLabel } = await open();

      byLabel(row('Yapılacak'), TONES.orange.label).click();
      fixture.detectChanges();

      const req = http.expectOne('/api/organizer/colors/yapilacak');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ name: 'Yapılacak', tone: 'orange' });
      req.flush({ id: 'yapilacak', name: 'Yapılacak', tone: 'orange' });
      await settle(fixture);
      http.expectOne('/api/organizer').flush({ ...CATALOG, colors: [CATALOG.colors[0], { ...CATALOG.colors[1], tone: 'orange' }, CATALOG.colors[2]] });
      await settle(fixture);

      expect(byLabel(row('Yapılacak'), TONES.orange.label).getAttribute('aria-pressed')).toBe('true');
      expect(toneDisabled(byLabel(row('Önemli'), TONES.orange.label))).toBe(true);
    });

    it('shows the old tone again and says why when the server refuses the change', async () => {
      const { fixture, row, byLabel } = await open();

      byLabel(row('Yapılacak'), TONES.orange.label).click();
      fixture.detectChanges();
      http.expectOne('/api/organizer/colors/yapilacak').flush({ detail: 'Bu ton başka bir renkte.' }, { status: 400, statusText: 'Bad Request' });
      await settle(fixture);

      expect(byLabel(row('Yapılacak'), TONES.yellow.label).getAttribute('aria-pressed')).toBe('true');
      expect(byLabel(row('Yapılacak'), TONES.orange.label).getAttribute('aria-pressed')).toBe('false');
      expect(row('Yapılacak').querySelector('[role="alert"]')!.textContent).toContain('Bu ton başka bir renkte.');
    });
  });

  describe('a name and a tone changed in a row, one right after the other', () => {
    const ACIL = { ...CATALOG, colors: [{ id: 'onemli', name: 'Acil', tone: 'red' as const }, ...CATALOG.colors.slice(1)] };
    const ORANGE = { ...CATALOG, colors: [{ id: 'onemli', name: 'Önemli', tone: 'orange' as const }, ...CATALOG.colors.slice(1)] };
    const BOTH = { ...CATALOG, colors: [{ id: 'onemli', name: 'Acil', tone: 'orange' as const }, ...CATALOG.colors.slice(1)] };

    it('a tone picked while the name is being saved waits for it, then goes out with the saved name', async () => {
      const { fixture, row, byLabel, nameField } = await open();
      const field = nameField('Önemli');
      const orange = byLabel(row('Önemli'), TONES.orange.label);

      // Clicking a swatch takes focus out of the field first, which saves the name.
      field.value = 'Acil';
      field.dispatchEvent(new Event('blur'));
      orange.click();
      fixture.detectChanges();

      const name = http.expectOne('/api/organizer/colors/onemli');
      expect(name.request.body).toEqual({ name: 'Acil', tone: 'red' });
      // Not lost, and not sent yet; the palette already shows the pick.
      http.expectNone('/api/organizer/colors/onemli');
      expect(orange.getAttribute('aria-pressed')).toBe('true');
      name.flush({ id: 'onemli', name: 'Acil', tone: 'red' });
      await settle(fixture);
      http.expectOne('/api/organizer').flush(ACIL);
      await settle(fixture);

      const tone = http.expectOne('/api/organizer/colors/onemli');
      expect(tone.request.body).toEqual({ name: 'Acil', tone: 'orange' });
      tone.flush({ id: 'onemli', name: 'Acil', tone: 'orange' });
      await settle(fixture);
      http.expectOne('/api/organizer').flush(BOTH);
      await settle(fixture);

      expect(byLabel(row('Acil'), TONES.orange.label).getAttribute('aria-pressed')).toBe('true');
      expect(nameField('Acil').value).toBe('Acil');
    });

    it('a name saved while the tone is being saved waits for it, then goes out with the saved tone', async () => {
      const { fixture, row, byLabel, nameField } = await open();
      const field = nameField('Önemli');

      byLabel(row('Önemli'), TONES.orange.label).click();
      fixture.detectChanges();
      const tone = http.expectOne('/api/organizer/colors/onemli');
      expect(tone.request.body).toEqual({ name: 'Önemli', tone: 'orange' });

      rename(field, 'Acil');
      http.expectNone('/api/organizer/colors/onemli');
      tone.flush({ id: 'onemli', name: 'Önemli', tone: 'orange' });
      await settle(fixture);
      http.expectOne('/api/organizer').flush(ORANGE);
      await settle(fixture);

      const name = http.expectOne('/api/organizer/colors/onemli');
      expect(name.request.body).toEqual({ name: 'Acil', tone: 'orange' });
      name.flush({ id: 'onemli', name: 'Acil', tone: 'orange' });
      await settle(fixture);
      http.expectOne('/api/organizer').flush(BOTH);
      await settle(fixture);

      expect(field.value).toBe('Acil');
      expect(byLabel(row('Acil'), TONES.orange.label).getAttribute('aria-pressed')).toBe('true');
    });

    it('when the first change is refused the second still goes out, and the palette shows what is saved', async () => {
      const { fixture, row, byLabel, nameField } = await open();
      const field = nameField('Önemli');

      field.value = 'Yapılacak';
      field.dispatchEvent(new Event('blur'));
      byLabel(row('Önemli'), TONES.orange.label).click();
      fixture.detectChanges();
      http.expectOne('/api/organizer/colors/onemli').flush({ detail: 'Bu adda bir renk zaten var.' }, { status: 400, statusText: 'Bad Request' });
      await settle(fixture);

      expect(field.value).toBe('Önemli');
      const tone = http.expectOne('/api/organizer/colors/onemli');
      expect(tone.request.body).toEqual({ name: 'Önemli', tone: 'orange' });
      tone.flush({ id: 'onemli', name: 'Önemli', tone: 'orange' });
      await settle(fixture);
      http.expectOne('/api/organizer').flush(ORANGE);
      await settle(fixture);

      expect(byLabel(row('Önemli'), TONES.orange.label).getAttribute('aria-pressed')).toBe('true');
    });
  });

  it('names the palette of each color for screen readers', async () => {
    const { row } = await open();

    const group = row('Yapılacak').querySelector('p-selectbutton')!;
    const label = document.getElementById(group.getAttribute('aria-labelledby')!)!;
    expect(label.textContent).toBe('Ton: Yapılacak');
  });

  describe('renaming', () => {
    it('saves a new name on Enter', async () => {
      const { fixture, nameField } = await open();

      rename(nameField('Önemli'), '  Acil  ');

      const req = http.expectOne('/api/organizer/colors/onemli');
      expect(req.request.body).toEqual({ name: 'Acil', tone: 'red' });
      req.flush({ id: 'onemli', name: 'Acil', tone: 'red' });
      await settle(fixture);
      http.expectOne('/api/organizer').flush({ ...CATALOG, colors: [{ ...CATALOG.colors[0], name: 'Acil' }, ...CATALOG.colors.slice(1)] });
      await settle(fixture);
    });

    it('saves on blur, once', async () => {
      const { fixture, nameField } = await open();
      const field = nameField('Ali');

      field.value = 'Ali Bey';
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      field.dispatchEvent(new Event('blur'));

      const req = http.expectOne('/api/organizer/tags/ali');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ name: 'Ali Bey' });
      req.flush({ id: 'ali', name: 'Ali Bey' });
      await settle(fixture);
      http.expectOne('/api/organizer').flush(CATALOG);
      await settle(fixture);
    });

    it('saves when the field loses focus, without Enter', async () => {
      const { fixture, nameField } = await open();
      const field = nameField('Ali');

      field.value = 'Ali Bey';
      field.dispatchEvent(new Event('blur'));

      const req = http.expectOne('/api/organizer/tags/ali');
      expect(req.request.body).toEqual({ name: 'Ali Bey' });
      req.flush({ id: 'ali', name: 'Ali Bey' });
      await settle(fixture);
      http.expectOne('/api/organizer').flush(CATALOG);
      await settle(fixture);
    });

    it('does not call the server when the name did not change', async () => {
      const { nameField } = await open();
      const field = nameField('Önemli');

      field.dispatchEvent(new Event('blur'));
      rename(field, 'Önemli');

      http.expectNone((r) => r.method !== 'GET');
    });

    it('sends nothing for an edit given up with Escape, even though leaving the field blurs it', async () => {
      const { fixture, nameField } = await open();
      const field = nameField('Önemli');
      field.value = 'Başka';

      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      field.dispatchEvent(new Event('blur'));
      await settle(fixture);

      expect(field.value).toBe('Önemli');
      http.expectNone((r) => r.method !== 'GET');
    });

    it('puts the old name back and says why when the server refuses', async () => {
      const { fixture, row, nameField } = await open();
      const field = nameField('Önemli');

      rename(field, 'Yapılacak');
      http.expectOne('/api/organizer/colors/onemli').flush({ detail: 'Bu adda bir renk zaten var.' }, { status: 400, statusText: 'Bad Request' });
      await settle(fixture);

      expect(field.value).toBe('Önemli');
      const alert = row('Önemli').querySelector('[role="alert"]')!;
      expect(alert.textContent).toContain('Bu adda bir renk zaten var.');
    });

    it('puts the old name back without asking when the name is empty', async () => {
      const { fixture, row, nameField } = await open();
      const field = nameField('Önemli');

      rename(field, '   ');
      fixture.detectChanges();

      expect(field.value).toBe('Önemli');
      expect(row('Önemli').querySelector('[role="alert"]')!.textContent).toContain('Ad boş olamaz.');
    });

    it('reverts the field on Escape and keeps the dialog open', async () => {
      const { fixture, body, nameField } = await open();
      const field = nameField('Önemli');
      field.value = 'Başka';

      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(fixture);

      expect(field.value).toBe('Önemli');
      expect(fixture.componentInstance.open()).toBe(true);
      expect(body.querySelector('[role="dialog"]')).not.toBeNull();
    });

    describe('Escape', () => {
      const escape = (target: EventTarget = document) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, which: 27, bubbles: true }));

      it('closes the dialog from a name field that has nothing waiting: focus starts in the first one, so Escape must not stop there', async () => {
        const { fixture, body, nameField } = await open();
        const field = nameField('Önemli');
        field.focus();

        escape(field);
        await settle(fixture);

        expect(fixture.componentInstance.open()).toBe(false);
        await settle(fixture);
        expect(body.querySelector('[role="dialog"]')).toBeNull();
        http.expectNone((r) => r.method !== 'GET');
      });

      it('gives up a typed name first, and closes on the next Escape', async () => {
        const { fixture, nameField } = await open();
        const field = nameField('Önemli');
        field.focus();
        field.value = 'Başka';

        escape(field);
        await settle(fixture);
        expect(field.value).toBe('Önemli');
        expect(fixture.componentInstance.open()).toBe(true);

        escape(field);
        await settle(fixture);
        expect(fixture.componentInstance.open()).toBe(false);
        http.expectNone((r) => r.method !== 'GET');
      });

      it('closes the dialog from a tag name field too', async () => {
        const { fixture, nameField } = await open();
        const field = nameField('Ali');
        field.focus();

        escape(field);
        await settle(fixture);

        expect(fixture.componentInstance.open()).toBe(false);
      });

      it('closes the dialog from a button in it', async () => {
        const { fixture, button } = await open();
        const add = button('+ Yeni etiket');
        add.focus();

        escape(add);
        await settle(fixture);

        expect(fixture.componentInstance.open()).toBe(false);
      });
    });

    describe('the counts while the recordings load', () => {
      /** Opens the dialog but leaves the recordings request unanswered. */
      async function openPending() {
        const fixture = TestBed.createComponent(Host);
        fixture.detectChanges();
        const load = TestBed.inject(OrganizerCatalogStore).load();
        http.expectOne('/api/organizer').flush(CATALOG);
        await load;
        fixture.componentInstance.open.set(true);
        fixture.detectChanges();
        const request = http.expectOne('/api/transcripts');
        await settle(fixture);
        const cell = (label: string) => document.body.querySelector<HTMLElement>(`[data-row="${label}"]`)!.querySelectorAll('td')[1];
        return { fixture, request, cell };
      }

      it('shows a skeleton in each tag row where the count will be, then the counts', async () => {
        const { fixture, request, cell } = await openPending();

        for (const tag of ['Zeynep', 'İş', 'Ali']) {
          expect(cell(tag).querySelector('p-skeleton')).not.toBeNull();
          expect(cell(tag).textContent).not.toContain('kayıtta');
        }
        expect(cell('Ali').querySelector('p-skeleton')!.getAttribute('aria-hidden')).toBe('true');

        request.flush([summary('ready', { tagIds: ['ali'] })]);
        await settle(fixture);

        expect(document.body.querySelector('[data-row="Ali"] p-skeleton')).toBeNull();
        expect(cell('Ali').textContent).toContain('1 kayıtta');
        expect(cell('Zeynep').textContent).toContain('0 kayıtta');
      });

      it('takes the skeleton away, and shows no count, when the recordings cannot be fetched', async () => {
        const { fixture, request, cell } = await openPending();
        expect(cell('Ali').querySelector('p-skeleton')).not.toBeNull();

        request.flush(null, { status: 500, statusText: 'Server Error' });
        await settle(fixture);

        expect(document.body.querySelector('[data-row="Ali"] p-skeleton')).toBeNull();
        expect(cell('Ali').textContent!.trim()).toBe('');
      });

      it('does not shimmer the skeleton when the system asks for less motion', async () => {
        vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {} }));
        const { cell } = await openPending();
        expect(cell('Ali').querySelector('p-skeleton')!.classList).toContain('p-skeleton-animation-none');
      });
    });

    it('says the list could not be refreshed when the change was saved but the reload failed', async () => {
      const { fixture, row, nameField } = await open();
      const field = nameField('Ali');

      rename(field, 'Ali Bey');
      http.expectOne('/api/organizer/tags/ali').flush({ id: 'ali', name: 'Ali Bey' });
      await settle(fixture);
      http.expectOne('/api/organizer').flush('', { status: 500, statusText: 'Server Error' });
      await settle(fixture);

      expect(row('Ali').querySelector('[role="alert"]')!.textContent).toContain('Kaydedildi, ancak liste yenilenemedi.');
      // The server has the new name, so the field keeps what the person typed.
      expect(field.value).toBe('Ali Bey');
    });
  });

  describe('order', () => {
    it('moves a color down with the new order in the request', async () => {
      const { fixture, row, byLabel } = await open();

      byLabel(row('Önemli'), 'Aşağı taşı: Önemli').click();

      const req = http.expectOne('/api/organizer/colors/order');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ ids: ['yapilacak', 'onemli', 'yapildi'] });
      req.flush(CATALOG);
      await settle(fixture);
      http.expectOne('/api/organizer').flush(CATALOG);
      await settle(fixture);
    });

    it('cannot move the first color up or the last one down', async () => {
      const { row, byLabel } = await open();

      expect(byLabel(row('Önemli'), 'Yukarı taşı: Önemli').disabled).toBe(true);
      expect(byLabel(row('Yapıldı'), 'Aşağı taşı: Yapıldı').disabled).toBe(true);
      expect(byLabel(row('Yapılacak'), 'Yukarı taşı: Yapılacak').disabled).toBe(false);
    });
  });

  describe('adding', () => {
    it('adds a color with the first free tone and name, and focuses its name', async () => {
      const { fixture, button, nameField } = await open({
        colors: [...CATALOG.colors, { id: 'yeni-renk', name: 'Yeni renk', tone: 'orange' }],
        tags: [],
      });

      button('+ Yeni renk').click();

      const req = http.expectOne('/api/organizer/colors');
      expect(req.request.method).toBe('POST');
      // orange is taken, so lime; "Yeni renk" is taken, so the next number.
      expect(req.request.body).toEqual({ name: 'Yeni renk 2', tone: 'lime' });
      req.flush({ id: 'yeni-renk-2', name: 'Yeni renk 2', tone: 'lime' });
      await settle(fixture);
      http.expectOne('/api/organizer').flush({
        colors: [...CATALOG.colors, { id: 'yeni-renk', name: 'Yeni renk', tone: 'orange' }, { id: 'yeni-renk-2', name: 'Yeni renk 2', tone: 'lime' }],
        tags: [],
      });
      await settle(fixture);

      expect(document.activeElement).toBe(nameField('Yeni renk 2'));
    });

    it('is disabled at 10 colors', async () => {
      const tones = Object.keys(TONES) as ColorTone[];
      const { button } = await open({ colors: tones.map((tone) => ({ id: tone, name: TONES[tone].label, tone })), tags: [] });

      expect(button('+ Yeni renk').disabled).toBe(true);
    });

    it('adds a tag named "Yeni etiket", then "Yeni etiket 2", and focuses it', async () => {
      const { fixture, button, nameField } = await open({ colors: [], tags: [{ id: 'yeni-etiket', name: 'Yeni etiket' }] });

      button('+ Yeni etiket').click();

      const req = http.expectOne('/api/organizer/tags');
      expect(req.request.body).toEqual({ name: 'Yeni etiket 2' });
      req.flush({ id: 'yeni-etiket-2', name: 'Yeni etiket 2' });
      await settle(fixture);
      http.expectOne('/api/organizer').flush({
        colors: [],
        tags: [
          { id: 'yeni-etiket', name: 'Yeni etiket' },
          { id: 'yeni-etiket-2', name: 'Yeni etiket 2' },
        ],
      });
      await settle(fixture);

      expect(document.activeElement).toBe(nameField('Yeni etiket 2'));
    });
  });

  describe('deleting', () => {
    it('asks first and names the number of recordings that use the color', async () => {
      const { byLabel, row } = await open(CATALOG, [
        summary('ready', { id: 'a', colorId: 'yapilacak' }),
        summary('ready', { id: 'b', colorId: 'yapilacak' }),
      ]);
      const ask = vi.spyOn(confirm, 'confirm');

      byLabel(row('Yapılacak'), 'Sil: Yapılacak').click();

      expect(ask).toHaveBeenCalledOnce();
      expect(ask.mock.calls[0][0].message).toBe('‘Yapılacak’ 2 kayıtta kullanılıyor. Kayıtlar silinmez, yalnızca bu renk kalkar.');
      http.expectNone('/api/organizer/colors/yapilacak');
    });

    it('says so when nothing uses the tag, and deletes it once confirmed', async () => {
      const { fixture, byLabel, row } = await open();
      const ask = vi.spyOn(confirm, 'confirm');

      byLabel(row('Zeynep'), 'Sil: Zeynep').click();

      const options = ask.mock.calls[0][0];
      expect(options.message).toBe('‘Zeynep’ hiçbir kayıtta kullanılmıyor.');
      options.accept!();
      await answer(fixture, 'DELETE', '/api/organizer/tags/zeynep', null, { ...CATALOG, tags: CATALOG.tags.slice(1) });
    });

    it('puts focus on the add button of its kind once the delete went through, since the trash button that had it is gone', async () => {
      const { fixture, byLabel, row } = await open();
      const ask = vi.spyOn(confirm, 'confirm');
      byLabel(row('Zeynep'), 'Sil: Zeynep').click();

      ask.mock.calls[0][0].accept!();
      await answer(fixture, 'DELETE', '/api/organizer/tags/zeynep', null, { ...CATALOG, tags: CATALOG.tags.slice(1) });
      await settle(fixture);

      expect(document.activeElement).toBe(document.body.querySelector('[data-add="tag"] button'));
      expect(document.activeElement!.textContent).toContain('+ Yeni etiket');
    });

    it('gives focus back to the trash button when the delete is declined', async () => {
      const { byLabel, row } = await open();
      const ask = vi.spyOn(confirm, 'confirm');
      const trash = byLabel(row('Zeynep'), 'Sil: Zeynep');
      trash.focus();
      trash.click();

      // The confirm dialog took focus meanwhile; "Vazgeç" hands it back.
      (document.activeElement as HTMLElement | null)?.blur();
      ask.mock.calls[0][0].reject!();

      expect(document.activeElement).toBe(trash);
    });

    it('words a tag in use as a tag', async () => {
      const { byLabel, row } = await open(CATALOG, [summary('ready', { tagIds: ['is'] })]);
      const ask = vi.spyOn(confirm, 'confirm');

      byLabel(row('İş'), 'Sil: İş').click();

      expect(ask.mock.calls[0][0].message).toBe('‘İş’ 1 kayıtta kullanılıyor. Kayıtlar silinmez, yalnızca bu etiket kalkar.');
    });

    it('shows the server message under the row when the delete is refused', async () => {
      const { fixture, byLabel, row } = await open();
      const ask = vi.spyOn(confirm, 'confirm');

      byLabel(row('Yapıldı'), 'Sil: Yapıldı').click();
      ask.mock.calls[0][0].accept!();
      http.expectOne('/api/organizer/colors/yapildi').flush({ detail: 'Silinemedi.' }, { status: 409, statusText: 'Conflict' });
      await settle(fixture);

      expect(row('Yapıldı').querySelector('[role="alert"]')!.textContent).toContain('Silinemedi.');
    });
  });

  it('still asks before deleting, without a number, when the recordings could not be fetched', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const load = TestBed.inject(OrganizerCatalogStore).load();
    http.expectOne('/api/organizer').flush(CATALOG);
    await load;
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    http.expectOne('/api/transcripts').flush('', { status: 500, statusText: 'Server Error' });
    await settle(fixture);
    const ask = vi.spyOn(confirm, 'confirm');

    document.body.querySelector<HTMLButtonElement>('[aria-label="Sil: Ali"]')!.click();

    expect(ask.mock.calls[0][0].message).toBe('‘Ali’ silinecek. Kayıtlar silinmez, yalnızca bu etiket kalkar.');
    expect(document.body.querySelector('[data-row="Ali"]')!.textContent).not.toContain('kayıtta');
  });

  it('does not fetch anything while closed', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();

    http.expectNone('/api/transcripts');
  });
});

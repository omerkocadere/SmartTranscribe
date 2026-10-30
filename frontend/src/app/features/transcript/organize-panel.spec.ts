import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { OrganizerCatalog, TranscriptSummary } from '@core/api/models';
import { ConfirmationService, MessageService } from 'primeng/api';
import { MultiSelect } from 'primeng/multiselect';
import { summary } from '../../testing/fixtures';
import { OrganizationDraft } from './organization-draft';
import { OrganizePanel } from './organize-panel';

const CATALOG: OrganizerCatalog = {
  colors: [
    { id: 'onemli', name: 'Önemli', tone: 'red' },
    { id: 'yapilacak', name: 'Yapılacak', tone: 'yellow' },
    { id: 'yapildi', name: 'Yapıldı', tone: 'green' },
  ],
  tags: [
    { id: 'unal', name: 'Ünal Bey' },
    { id: 'is', name: 'İş' },
  ],
};
const PUT = '/api/transcripts/abc/organization';
const TAGS = { method: 'POST', url: '/api/organizer/tags' };

/** The panel is handed its draft by the page; this host does the same. */
@Component({ imports: [OrganizePanel], providers: [OrganizationDraft], template: '<app-organize-panel />' })
class Host {}

describe('OrganizePanel', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    // jsdom has no matchMedia, which the PrimeNG overlay motion asks for when a panel opens.
    vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }));
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), MessageService, ConfirmationService],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    http.verify();
  });

  async function render(from: TranscriptSummary = summary('transcribing')) {
    const fixture = TestBed.createComponent(Host);
    const draft = fixture.debugElement.injector.get(OrganizationDraft);
    draft.init(from.id, from);
    fixture.detectChanges();
    http.expectOne('/api/organizer').flush(CATALOG);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const note = () => el.querySelector<HTMLTextAreaElement>('textarea')!;
    const button = (label: string) => [...el.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent!.trim() === label);
    const addNote = () => button('+ Not ekle');
    /** The note as text, when it is not being edited. */
    const noteText = () => el.querySelector<HTMLElement>('[data-note-text]');
    /** Opens the editor the way a user does: "+ Not ekle" for an empty note, "Düzenle" for one with text. */
    const openNote = () => {
      (addNote() ?? button('Düzenle'))!.click();
      fixture.detectChanges();
      return note();
    };
    const status = () => el.querySelector('[aria-live="polite"]')!.textContent ?? '';
    const panel = () => fixture.debugElement.query(By.directive(OrganizePanel)).componentInstance as { createTag(name: string): Promise<void> };
    return { fixture, el, draft, note, addNote, noteText, button, openNote, status, panel };
  }

  /** Lets timers, microtasks and the overlay's animation frames run, then renders. */
  async function settle(fixture: ComponentFixture<unknown>) {
    await vi.advanceTimersByTimeAsync(50);
    fixture.detectChanges();
  }

  function type(note: HTMLTextAreaElement, text: string) {
    note.value = text;
    note.dispatchEvent(new Event('input'));
  }

  it('is usable on a transcript that is still being processed', async () => {
    const { el, openNote } = await render(summary('transcribing'));

    expect(el.textContent).toContain('Renk');
    expect(el.textContent).toContain('Etiketler');
    const note = openNote();
    expect(note.getAttribute('aria-label')).toBe('Not');
    expect(note.disabled).toBe(false);
  });

  it('is a small card headed and named "Düzenleme" with named controls of the default size', async () => {
    const { el } = await render();

    expect(el.querySelector('h2')!.textContent!.trim()).toBe('Düzenleme');
    expect(el.querySelector('section')!.getAttribute('aria-labelledby')).toBe(el.querySelector('h2')!.id);
    expect(el.querySelector('section')!.hasAttribute('aria-label')).toBe(false);
    // Named after what it is, not after the color it shows.
    expect(el.querySelector('p-select [role="combobox"]')!.getAttribute('aria-label')).toBe('Renk');
    // The default size: PrimeNG's small fields are 0.75rem text, below the smallest text in the app (text-sm).
    expect(el.querySelector('p-select')!.classList).not.toContain('p-select-sm');
    expect(el.querySelector('p-multiselect')!.classList).not.toContain('p-multiselect-sm');
  });

  it('an empty note is only a "+ Not ekle" button; clicking it opens the field and focuses it', async () => {
    const { el, fixture, note, addNote } = await render();

    expect(note()).toBeNull();
    expect(addNote()).toBeDefined();
    expect(addNote()!.closest('[data-note-actions]')!.classList).toContain('justify-end');

    addNote()!.click();
    fixture.detectChanges();

    expect(note().getAttribute('aria-label')).toBe('Not');
    expect(note().rows).toBe(2);
    // Typed text as big as the note read as text: the default size, not PrimeNG's small one.
    expect(note().className).not.toContain('p-textarea-sm');
    expect(note().hasAttribute('psize')).toBe(false);
    expect(document.activeElement).toBe(note());
    expect(addNote()).toBeUndefined();
    expect(el.textContent).not.toContain('+ Not ekle');
  });

  it('a recording that has a note shows it as plain text, with "Düzenle" and no field', async () => {
    const { note, addNote, noteText, button } = await render(summary('ready', { note: 'Önceki not\nikinci satır' }));

    expect(note()).toBeNull();
    expect(noteText()!.textContent).toBe('Önceki not\nikinci satır');
    expect(noteText()!.classList).toContain('whitespace-pre-line');
    expect(button('Düzenle')!.getAttribute('aria-label')).toBe('Notu düzenle');
    expect(addNote()).toBeUndefined();
    // On its own line under the text, pushed to the right.
    const row = button('Düzenle')!.closest<HTMLElement>('[data-note-actions]')!;
    expect(row.classList).toContain('justify-end');
    expect(row.contains(noteText())).toBe(false);
    expect(noteText()!.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('"Düzenle" opens a focused field with the note, and typing saves it as before', async () => {
    const { fixture, note, noteText, button } = await render(summary('ready', { note: 'Önceki not' }));

    button('Düzenle')!.click();
    fixture.detectChanges();
    await settle(fixture); // ngModel writes the field's value a microtask later

    expect(note().value).toBe('Önceki not');
    expect(document.activeElement).toBe(note());
    expect(noteText()).toBeNull();

    type(note(), 'Yeni not');
    await vi.advanceTimersByTimeAsync(800);
    expect(http.expectOne(PUT).request.body.note).toBe('Yeni not');
  });

  it('Tamam sends what is still waiting, goes back to the text and puts focus on "Düzenle"', async () => {
    const { fixture, note, noteText, button, openNote } = await render();

    type(openNote(), 'Bitti');
    button('Tamam')!.click();
    fixture.detectChanges();
    await settle(fixture);

    // No 800 ms wait: Tamam sends it at once.
    expect(http.expectOne(PUT).request.body.note).toBe('Bitti');
    expect(note()).toBeNull();
    expect(noteText()!.textContent).toBe('Bitti');
    expect(document.activeElement).toBe(button('Düzenle'));
  });

  it('Esc goes back to the text too, keeping what was typed for the autosave', async () => {
    const { fixture, note, noteText, button } = await render(summary('ready', { note: 'x' }));
    button('Düzenle')!.click();
    fixture.detectChanges();

    type(note(), 'xy');
    note().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    await settle(fixture);

    expect(note()).toBeNull();
    expect(noteText()!.textContent).toBe('xy');
    expect(document.activeElement).toBe(button('Düzenle'));
    await vi.advanceTimersByTimeAsync(800);
    expect(http.expectOne(PUT).request.body.note).toBe('xy');
  });

  it('clearing the note keeps the field (and the cursor) in place; after Tamam an empty note is "+ Not ekle" again', async () => {
    const { el, fixture, note, addNote, button } = await render(summary('ready', { note: 'x' }));
    button('Düzenle')!.click();
    fixture.detectChanges();
    const field = note();

    type(field, '');
    await settle(fixture);

    expect(note()).toBe(field);
    expect(document.activeElement).toBe(field);
    expect(addNote()).toBeUndefined();
    expect(el.textContent).not.toContain('+ Not ekle');

    button('Tamam')!.click();
    fixture.detectChanges();
    await settle(fixture);
    http.expectOne(PUT).flush(null);

    expect(note()).toBeNull();
    expect(document.activeElement).toBe(addNote());
  });

  it('keeps the save state visible while the note field is still closed', async () => {
    const { el, fixture, draft } = await render();

    draft.setColor('yapildi');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    expect(el.querySelector('textarea')).toBeNull();
    expect(el.textContent).toContain('Kaydediliyor…');
    http.expectOne(PUT).flush(null);
  });

  it('shows the chosen color by name and the tags as chips', async () => {
    const { el } = await render(summary('ready', { colorId: 'yapilacak', tagIds: ['unal'] }));

    expect(el.querySelector('p-select')!.textContent).toContain('Yapılacak');
    expect(el.querySelector('p-multiselect')!.textContent).toContain('Ünal Bey');
  });

  it('names the chip remove button and leaves it visible to assistive technology', async () => {
    const { el } = await render(summary('ready', { tagIds: ['unal'] }));

    const remove = el.querySelector('.p-chip-remove-icon')!;
    // PrimeNG's icon marks itself aria-hidden although the button is focusable (axe: aria-hidden-focus); the panel takes the attribute off.
    expect(remove.hasAttribute('aria-hidden')).toBe(false);
    expect(remove.getAttribute('aria-label')).toBe('Etiketi kaldır');
    expect(remove.getAttribute('tabindex')).toBe('0');
  });

  it('shows no color as "Yok"', async () => {
    const { el } = await render(summary('ready'));
    expect(el.querySelector('p-select')!.textContent).toContain('Yok');
  });

  it('the note holds at most 2000 characters', async () => {
    const { openNote } = await render();
    expect(openNote().maxLength).toBe(2000);
  });

  it('typing the note saves it 800 ms later and says so', async () => {
    const { openNote, fixture, status } = await render();

    type(openNote(), 'Toplantı notu');
    http.expectNone(PUT);
    await vi.advanceTimersByTimeAsync(800);
    const req = http.expectOne(PUT);
    expect(req.request.body).toEqual({ colorId: null, tagIds: [], note: 'Toplantı notu' });
    fixture.detectChanges();
    expect(status()).toContain('Kaydediliyor…');

    req.flush(null);
  });

  it('says Kaydedildi once the save is through and Kaydedilemedi, tekrar denenecek when it fails', async () => {
    const { openNote, note, fixture, status } = await render();

    type(openNote(), 'a');
    await vi.advanceTimersByTimeAsync(800);
    http.expectOne(PUT).flush(null);
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(status()).toContain('Kaydedildi');

    type(note(), 'ab');
    await vi.advanceTimersByTimeAsync(800);
    http.expectOne(PUT).flush(null, { status: 500, statusText: 'Server Error' });
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(status()).toContain('Kaydedilemedi, tekrar denenecek');

    await vi.advanceTimersByTimeAsync(5000);
    http.expectOne(PUT).flush(null);
  });

  it('counts the characters left only when fewer than 200 remain', async () => {
    const { el, fixture, note, openNote } = await render(summary('ready', { note: 'x'.repeat(1800) }));
    openNote();
    expect(el.textContent).not.toContain('karakter kaldı');

    type(note(), 'x'.repeat(1801));
    await settle(fixture);
    expect(el.textContent).toContain('199 karakter kaldı');

    type(note(), 'x'.repeat(2000));
    await settle(fixture);
    expect(el.textContent).toContain('0 karakter kaldı');

    await vi.advanceTimersByTimeAsync(800);
    http.expectOne(PUT).flush(null);
  });

  it('picking a color saves at once', async () => {
    const { el, fixture } = await render();

    el.querySelector<HTMLElement>('p-select')!.click();
    await settle(fixture);
    [...el.querySelectorAll<HTMLElement>('p-select li[role="option"]')].find(o => o.textContent?.includes('Yapıldı'))!.click();

    expect(http.expectOne(PUT).request.body).toEqual({ colorId: 'yapildi', tagIds: [], note: '' });
  });

  it('picking "Yok" takes the color away', async () => {
    const { el, fixture } = await render(summary('ready', { colorId: 'onemli' }));

    el.querySelector<HTMLElement>('p-select')!.click();
    await settle(fixture);
    [...el.querySelectorAll<HTMLElement>('p-select li[role="option"]')].find(o => o.textContent?.trim() === 'Yok')!.click();

    expect(http.expectOne(PUT).request.body.colorId).toBeNull();
  });

  it('choosing and removing tags saves the full list', async () => {
    const { fixture } = await render(summary('ready', { tagIds: ['unal'] }));
    const tags = fixture.debugElement.query(By.directive(MultiSelect)).componentInstance as MultiSelect;

    tags.updateModel(['unal', 'is'], new Event('click'));
    const added = http.expectOne(PUT);
    expect(added.request.body.tagIds).toEqual(['unal', 'is']);
    added.flush(null);
    await settle(fixture);

    tags.updateModel(['is'], new Event('click'));
    expect(http.expectOne(PUT).request.body.tagIds).toEqual(['is']);
  });

  it('a typed name that no tag has yet can be created and is added to the recording', async () => {
    const { el, fixture } = await render();
    const tags = fixture.debugElement.query(By.directive(MultiSelect)).componentInstance as MultiSelect;

    tags.show();
    await settle(fixture);
    const filter = el.querySelector<HTMLInputElement>('input.p-multiselect-filter')!;
    filter.value = 'Acil';
    filter.dispatchEvent(new Event('input'));
    await settle(fixture);

    const create = [...el.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.includes('"Acil" etiketini oluştur'))!;
    create.click();
    http.expectOne(TAGS).flush({ id: 'acil', name: 'Acil' });
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne('/api/organizer').flush({ ...CATALOG, tags: [...CATALOG.tags, { id: 'acil', name: 'Acil' }] });
    await vi.advanceTimersByTimeAsync(0);

    expect(http.expectOne(PUT).request.body.tagIds).toEqual(['acil']);
  });

  it('names the tag search field', async () => {
    const { el, fixture } = await render();
    const tags = fixture.debugElement.query(By.directive(MultiSelect)).componentInstance as MultiSelect;
    tags.show();
    await settle(fixture);
    expect(el.querySelector('input.p-multiselect-filter')!.getAttribute('aria-label')).toBe('Etiket ara');
    tags.hide();
    await settle(fixture);
  });

  it('says what the tag search field is for, and puts the cursor in it when the picker opens', async () => {
    const { el, fixture } = await render();
    const tags = fixture.debugElement.query(By.directive(MultiSelect)).componentInstance as MultiSelect;
    tags.show();
    await settle(fixture);
    const filter = el.querySelector<HTMLInputElement>('input.p-multiselect-filter')!;
    // Not an empty box: it finds a tag and makes one.
    expect(filter.getAttribute('placeholder')).toBe('Etiket ara ya da oluştur');
    // A typed name must land in the search, not in the picker's own hidden input (where a space would switch a tag off).
    expect(tags.autofocusFilter()).toBe(true);
    tags.hide();
    await settle(fixture);
  });

  it('draws the tick box of an option without its own input: an option is the control, a focusable input inside it fails axe (nested-interactive)', async () => {
    const { el, fixture } = await render();
    const tags = fixture.debugElement.query(By.directive(MultiSelect)).componentInstance as MultiSelect;
    tags.show();
    await settle(fixture);
    const inputs = Array.from(el.querySelectorAll<HTMLInputElement>('li[role="option"] input.p-checkbox-input'));
    expect(inputs.length).toBeGreaterThan(0);
    inputs.forEach(input => expect(input.classList).toContain('hidden!'));
    tags.hide();
    await settle(fixture);
  });

  it('gives focus back to the search field once a tag is created, since the button that was pressed is gone', async () => {
    const { el, fixture } = await render();
    const tags = fixture.debugElement.query(By.directive(MultiSelect)).componentInstance as MultiSelect;
    tags.show();
    await settle(fixture);
    const filter = el.querySelector<HTMLInputElement>('input.p-multiselect-filter')!;
    filter.value = 'Acil';
    filter.dispatchEvent(new Event('input'));
    await settle(fixture);
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.includes('"Acil" etiketini oluştur'))!.click();
    http.expectOne(TAGS).flush({ id: 'acil', name: 'Acil' });
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne('/api/organizer').flush({ ...CATALOG, tags: [...CATALOG.tags, { id: 'acil', name: 'Acil' }] });
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne(PUT).flush(null);
    await settle(fixture);

    expect(document.activeElement).toBe(el.ownerDocument.querySelector('.p-multiselect-overlay input[role="searchbox"]'));
    tags.hide();
    await settle(fixture);
  });

  it('does not offer to create a name a tag already has', async () => {
    const { el, fixture } = await render();
    const tags = fixture.debugElement.query(By.directive(MultiSelect)).componentInstance as MultiSelect;

    tags.show();
    await settle(fixture);
    const filter = el.querySelector<HTMLInputElement>('input.p-multiselect-filter')!;
    filter.value = 'iş';
    filter.dispatchEvent(new Event('input'));
    await settle(fixture);

    expect(el.textContent).not.toContain('etiketini oluştur');
  });

  it('matches an existing tag like the list search does, ignoring case and accents', async () => {
    const { el, fixture } = await render();
    const tags = fixture.debugElement.query(By.directive(MultiSelect)).componentInstance as MultiSelect;

    tags.show();
    await settle(fixture);
    const filter = el.querySelector<HTMLInputElement>('input.p-multiselect-filter')!;
    filter.value = 'IS';
    filter.dispatchEvent(new Event('input'));
    await settle(fixture);

    expect(el.textContent).not.toContain('etiketini oluştur');
  });

  it("shows the server's refusal in a toast when the tag cannot be created", async () => {
    const toast = vi.spyOn(TestBed.inject(MessageService), 'add');
    const { panel } = await render();

    const done = panel().createTag('Acil');
    http.expectOne(TAGS).flush({ detail: 'En fazla 200 etiket olabilir.' }, { status: 409, statusText: 'Conflict' });
    await done;

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'En fazla 200 etiket olabilir.' }));
  });

  it('when the tag was created but the list refresh fails, the message is ours and not the raw HTTP error', async () => {
    const toast = vi.spyOn(TestBed.inject(MessageService), 'add');
    const { panel } = await render();

    const done = panel().createTag('Acil');
    http.expectOne(TAGS).flush({ id: 'acil', name: 'Acil' });
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne('/api/organizer').flush(null, { status: 500, statusText: 'Server Error' });
    await done;

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ detail: 'Etiket oluşturuldu, ancak liste yenilenemedi.' }));
  });

  it('leaves managing colors and tags to the recordings list', async () => {
    const { el } = await render();
    expect(Array.from(el.querySelectorAll('button')).some((b) => b.textContent!.trim() === 'Renkleri ve etiketleri yönet')).toBe(false);
    expect(el.querySelector('app-manage-dialog')).toBeNull();
  });
});

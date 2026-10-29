import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OrganizerCatalog, TranscriptSummary } from '@core/api/models';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { summary } from '../../testing/fixtures';
import { supportOverlaysInJsdom } from '../../testing/jsdom-style';
import { HistoryRow } from './history-row';

const CATALOG: OrganizerCatalog = {
  colors: [{ id: 'onemli', name: 'Önemli', tone: 'red' }],
  tags: [
    { id: 'unal', name: 'Ünal Bey' },
    { id: 'adil', name: 'Adil Bey' },
  ],
};

describe('HistoryRow', () => {
  supportOverlaysInJsdom();
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
  });

  afterEach(() => document.body.replaceChildren());

  async function render(overrides: Partial<TranscriptSummary> = {}): Promise<{ fixture: ComponentFixture<HistoryRow>; el: HTMLElement }> {
    const loaded = TestBed.inject(OrganizerCatalogStore).load();
    TestBed.inject(HttpTestingController).expectOne('/api/organizer').flush(CATALOG);
    await loaded;

    const fixture = TestBed.createComponent(HistoryRow);
    fixture.componentRef.setInput('item', summary('ready', { id: 'r1', name: 'Ünal Bey 01', ...overrides }));
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('links the recording to its page', async () => {
    const { el } = await render();
    const link = el.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/t/r1');
    expect(link.textContent).toContain('Ünal Bey 01');
  });

  describe('selecting', () => {
    const box = (el: HTMLElement) => el.querySelector<HTMLInputElement>('p-checkbox input[type="checkbox"]')!;
    /** The PrimeNG checkbox element itself: it carries the classes that show and hide it. */
    const host = (el: HTMLElement) => el.querySelector<HTMLElement>('p-checkbox')!;

    it('has a checkbox named after the recording, outside the link', async () => {
      const { el } = await render();
      expect(box(el).getAttribute('aria-label')).toBe('Ünal Bey 01 kaydını seç');
      expect(box(el).closest('a')).toBeNull();
    });

    it('shows whether the recording is selected', async () => {
      const { fixture, el } = await render();
      expect(box(el).checked).toBe(false);
      fixture.componentRef.setInput('selected', true);
      await fixture.whenStable();
      expect(box(el).checked).toBe(true);
      expect(el.getAttribute('data-selected')).not.toBeNull();
    });

    it('is shown on hover or focus only, until something is selected', async () => {
      const { fixture, el } = await render();
      expect(host(el).className).toContain('opacity-0');
      expect(host(el).className).toContain('group-focus-within:opacity-100');
      fixture.componentRef.setInput('selectionVisible', true);
      await fixture.whenStable();
      expect(host(el).className).not.toContain('opacity-0');
    });

    it('reports a click, and whether Shift was held, without opening the recording', async () => {
      const { fixture, el } = await render();
      const toggles: { shift: boolean }[] = [];
      fixture.componentInstance.toggle.subscribe((t) => toggles.push(t));

      box(el).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      box(el).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));

      expect(toggles).toEqual([{ shift: false }, { shift: true }]);
    });
  });

  describe('tags', () => {
    it('shows gray "#" badges in the order the recording carries them, not by name', async () => {
      const { el } = await render({ tagIds: ['unal', 'adil'] });
      const badges = Array.from(el.querySelectorAll('[data-tag]')).map((b) => b.textContent!.replace(/\s+/g, ''));
      expect(badges).toEqual(['#ÜnalBey', '#AdilBey']);
    });

    it('skips a tag that no longer exists', async () => {
      const { el } = await render({ tagIds: ['gone', 'adil'] });
      expect(Array.from(el.querySelectorAll('[data-tag]')).map((b) => b.textContent!.replace(/\s+/g, ''))).toEqual(['#AdilBey']);
    });

    it('shows nothing for a recording without tags', async () => {
      const { el } = await render();
      expect(el.querySelector('[data-tag]')).toBeNull();
    });
  });

  describe('color', () => {
    it('has no stripe and no color name when the recording has no color', async () => {
      const { el } = await render();
      expect(el.querySelector('[data-color-line]')).toBeNull();
      expect(el.textContent).not.toContain('●');
    });

    it('ignores a color that is no longer in the catalog', async () => {
      const { el } = await render({ colorId: 'gone' });
      expect(el.querySelector('[data-color-line]')).toBeNull();
      expect(el.textContent).not.toContain('●');
    });

    it('ends the meta line with a dot and the color name, in the tone of the color', async () => {
      const { el } = await render({ colorId: 'onemli' });
      const name = el.querySelector<HTMLElement>('[data-color-name]')!;
      expect(name.textContent!.replace(/\s+/g, ' ').trim()).toBe('● Önemli');
      const probe = document.createElement('i');
      probe.style.color = '#f87171';
      expect(name.style.color).toBe(probe.style.color);
    });
  });

  describe('note', () => {
    const noteButton = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('button[aria-label="Not"]');
    const popover = () => document.body.querySelector<HTMLElement>('[role="dialog"]');

    it('has no note button without a note', async () => {
      const { el } = await render();
      expect(noteButton(el)).toBeNull();
    });

    it('opens the whole note, line breaks kept, with a link to edit the recording', async () => {
      const note = 'Teklifi gönder.\nİndirim: %10.';
      const { fixture, el } = await render({ note });
      expect(popover()).toBeNull();

      noteButton(el)!.click();
      await fixture.whenStable();

      const open = popover()!;
      expect(open).not.toBeNull();
      const text = open.querySelector<HTMLElement>('[data-note]')!;
      expect(text.textContent).toBe(note);
      expect(text.classList).toContain('whitespace-pre-line');

      const edit = Array.from(open.querySelectorAll('a')).find((a) => a.textContent!.trim() === 'Düzenle')!;
      expect(edit.getAttribute('href')).toBe('/t/r1');
    });
  });

  describe('note popover focus', () => {
    it('moves focus into the popover, then back to the note button on Escape', async () => {
      const { fixture, el } = await render({ note: 'Teklifi gönder.' });
      const button = el.querySelector<HTMLButtonElement>('button[aria-label="Not"]')!;

      button.click();
      await fixture.whenStable();
      const edit = Array.from(document.body.querySelectorAll('[role="dialog"] a')).find((a) => a.textContent!.trim() === 'Düzenle')!;
      await vi.waitFor(() => expect(document.activeElement).toBe(edit));

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await vi.waitFor(() => expect(document.activeElement).toBe(button));
    });
  });

  describe('delete', () => {
    it('asks the list to delete the recording', async () => {
      const { fixture, el } = await render();
      const removed: string[] = [];
      fixture.componentInstance.remove.subscribe(() => removed.push('r1'));

      el.querySelector<HTMLButtonElement>('button[aria-label="Ünal Bey 01 dökümünü sil"]')!.click();

      expect(removed).toEqual(['r1']);
    });

    it('cannot delete a recording that is still being processed', async () => {
      const { el } = await render({ status: 'transcribing' });
      expect(el.querySelector<HTMLButtonElement>('button[aria-label="Ünal Bey 01 dökümünü sil"]')!.disabled).toBe(true);
    });
  });
});

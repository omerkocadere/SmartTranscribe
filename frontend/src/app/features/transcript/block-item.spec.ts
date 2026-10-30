import { TestBed } from '@angular/core/testing';
import { detail } from '../../testing/fixtures';
import { supportOverlaysInJsdom } from '../../testing/jsdom-style';
import { BlockItem } from './block-item';

describe('BlockItem editing', () => {
  supportOverlaysInJsdom();

  async function render() {
    const fixture = TestBed.createComponent(BlockItem);
    fixture.componentRef.setInput('block', detail().document!.blocks[0]);
    fixture.componentRef.setInput('name', 'Konuşmacı 1');
    fixture.componentRef.setInput('color', '#fb923c');
    fixture.componentRef.setInput('editable', true);
    fixture.componentRef.setInput('speakers', [
      { key: 'S1', name: 'Konuşmacı 1' },
      { key: 'S2', name: 'Konuşmacı 2' },
    ]);
    const changes: string[] = [];
    fixture.componentInstance.textChange.subscribe(text => changes.push(text));
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    async function startEdit(text: string) {
      el.querySelector<HTMLElement>('p')!.click();
      await fixture.whenStable();
      const textarea = el.querySelector<HTMLTextAreaElement>('textarea')!;
      textarea.value = text;
      textarea.dispatchEvent(new Event('input'));
      return textarea;
    }
    const button = (label: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

    return { fixture, el, changes, startEdit, button };
  }

  afterEach(() => document.body.replaceChildren());

  it('lays time, speaker and text out in three columns from the sm width up, so every text starts in the same place', async () => {
    const { el } = await render();
    const grid = el.querySelector('div.grid')!;
    expect(grid.classList).toContain('sm:grid-cols-[5.5rem_10.5rem_1fr]');
    // On one baseline: the speaker's box is taller than a line of text.
    expect(grid.classList).toContain('sm:items-baseline');
    // The speaker and the text are the grid's own cells from sm up (the wrapper around them steps aside); below it they stack.
    expect(el.querySelector('p-select')!.parentElement!.classList).toContain('sm:contents');
  });

  it('shows the text as a block: an inline-block would hang a long text above the speaker beside it', async () => {
    const { el } = await render();
    expect(el.querySelector('.p-inplace-display')!.classList).toContain('block!');
  });

  it('types in the size the text is read in, so the words do not shrink when the editor opens', async () => {
    const { el, startEdit } = await render();
    const read = el.querySelector('p')!;
    expect(read.classList).not.toContain('text-sm');
    const textarea = await startEdit('Yeni');
    // The same text size and line height as the paragraph it replaces; the important variants beat PrimeNG's own 14 px field.
    expect(textarea.classList).toContain('text-base!');
    expect(textarea.classList).toContain('leading-relaxed!');
    expect(read.classList).toContain('leading-relaxed');
  });

  it('shows confirm and cancel buttons only while editing', async () => {
    const { el, startEdit, button } = await render();
    expect(button('Değişikliği onayla')).toBeNull();

    await startEdit('Yeni');
    expect(button('Değişikliği onayla')).not.toBeNull();
    expect(button('Düzenlemeyi iptal et')).not.toBeNull();
    expect(el.querySelector('p')).toBeNull();
  });

  it('confirm button saves the new text once', async () => {
    const { fixture, el, changes, startEdit, button } = await render();
    await startEdit('Yeni metin');

    button('Değişikliği onayla')!.click();
    await fixture.whenStable();

    expect(changes).toEqual(['Yeni metin']);
    expect(el.querySelector('textarea')).toBeNull();
  });

  it('cancel button discards the edit', async () => {
    const { fixture, el, changes, startEdit, button } = await render();
    await startEdit('Yeni metin');

    button('Düzenlemeyi iptal et')!.click();
    await fixture.whenStable();

    expect(changes).toEqual([]);
    expect(el.querySelector('textarea')).toBeNull();
    expect(el.querySelector('p')!.textContent).toContain('Merhaba Ünal Bey.');
  });

  it('grows with its text instead of scrolling (PrimeNG autoResize)', async () => {
    const { startEdit } = await render();
    const textarea = await startEdit('Uzun\nbir\nmetin');
    expect(textarea.classList).toContain('p-textarea-resizable');
    expect(textarea.style.overflow).toBe('hidden');
    expect(textarea.style.height).not.toBe('');
  });

  it('opens the editor from the keyboard: the text is a PrimeNG inplace display named "Metni düzenle: …"', async () => {
    const { fixture, el } = await render();
    const display = el.querySelector<HTMLElement>('.p-inplace-display')!;
    expect(display.getAttribute('role')).toBe('button');
    expect(display.getAttribute('aria-label')).toBe('Metni düzenle: Merhaba Ünal Bey.');

    display.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', bubbles: true, cancelable: true }));
    await fixture.whenStable();

    expect(el.querySelector('textarea')).not.toBeNull();
  });

  it('puts the cursor in the textarea as soon as editing starts', async () => {
    const { startEdit } = await render();
    const textarea = await startEdit('Yeni');
    expect(document.activeElement).toBe(textarea);
  });

  it('Escape discards the edit', async () => {
    const { fixture, el, changes, startEdit } = await render();
    const textarea = await startEdit('Yeni metin');

    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();

    expect(changes).toEqual([]);
    expect(el.querySelector('textarea')).toBeNull();
  });

  it('Escape ends only the edit: it does not travel on to whatever sits behind (a drawer, a selection)', async () => {
    const { fixture, el, startEdit } = await render();
    const textarea = await startEdit('Yeni metin');
    const behind = vi.fn();
    document.addEventListener('keydown', behind);

    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    document.removeEventListener('keydown', behind);

    expect(behind).not.toHaveBeenCalled();
    expect(el.querySelector('textarea')).toBeNull();
  });

  it('Escape also discards the edit while a button has focus', async () => {
    const { fixture, el, changes, startEdit, button } = await render();
    await startEdit('Yeni metin');

    const cancel = button('Düzenlemeyi iptal et')!;
    cancel.focus();
    cancel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();

    expect(changes).toEqual([]);
    expect(el.querySelector('textarea')).toBeNull();
  });

  it('only the buttons end editing: focus moving elsewhere leaves it open', async () => {
    const { fixture, el, changes, startEdit, button } = await render();
    const textarea = await startEdit('Yeni metin');

    button('Değişikliği onayla')!.focus();
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    await fixture.whenStable();

    expect(el.querySelector('textarea')).toBe(textarea);
    expect(changes).toEqual([]);
  });

  it('returns focus to the text after confirming with the keyboard', async () => {
    const { fixture, el, startEdit, button } = await render();
    await startEdit('Yeni metin');

    button('Değişikliği onayla')!.focus();
    button('Değişikliği onayla')!.click();
    await fixture.whenStable();

    expect(document.activeElement).toBe(el.querySelector('.p-inplace-display'));
  });

  it('returns focus to the text after cancelling', async () => {
    const { fixture, el, startEdit, button } = await render();
    await startEdit('Yeni metin');

    button('Düzenlemeyi iptal et')!.click();
    await fixture.whenStable();

    expect(document.activeElement).toBe(el.querySelector('.p-inplace-display'));
  });

  describe('speaker', () => {
    it('picks the speaker of the block from a PrimeNG select and reports the key', async () => {
      const { fixture, el } = await render();
      const speakers: string[] = [];
      fixture.componentInstance.speakerChange.subscribe((key) => speakers.push(key));
      const select = el.querySelector<HTMLElement>('p-select [role="combobox"]')!;
      expect(select.getAttribute('aria-label')).toMatch(/bloğunun konuşmacısı$/);

      select.click();
      await fixture.whenStable();
      Array.from(document.body.querySelectorAll<HTMLElement>('li[role="option"]')).find((o) => o.textContent!.trim() === 'Konuşmacı 2')!.click();
      await fixture.whenStable();

      expect(speakers).toEqual(['S2']);
    });
  });

  describe('seek', () => {
    it('asks to play from the time of the block', async () => {
      const { fixture, el } = await render();
      const seeks: number[] = [];
      fixture.componentInstance.seek.subscribe((ms) => seeks.push(ms));
      el.querySelector<HTMLButtonElement>('button[aria-label^="Kayda"]')!.click();
      expect(seeks).toEqual([detail().document!.blocks[0].startMs]);
    });
  });
});

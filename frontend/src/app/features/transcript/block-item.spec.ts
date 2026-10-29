import { TestBed } from '@angular/core/testing';
import { detail } from '../../testing/fixtures';
import { BlockItem } from './block-item';

describe('BlockItem editing', () => {
  async function render() {
    const fixture = TestBed.createComponent(BlockItem);
    fixture.componentRef.setInput('block', detail().document!.blocks[0]);
    fixture.componentRef.setInput('name', 'Konuşmacı 1');
    fixture.componentRef.setInput('color', '#fb923c');
    fixture.componentRef.setInput('editable', true);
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

    expect(document.activeElement).toBe(el.querySelector('p'));
  });

  it('returns focus to the text after cancelling', async () => {
    const { fixture, el, startEdit, button } = await render();
    await startEdit('Yeni metin');

    button('Düzenlemeyi iptal et')!.click();
    await fixture.whenStable();

    expect(document.activeElement).toBe(el.querySelector('p'));
  });
});

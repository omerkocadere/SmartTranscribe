import { hasOpenOverlay } from './open-overlay';

describe('hasOpenOverlay', () => {
  afterEach(() => document.body.replaceChildren());

  const add = (html: string) => document.body.insertAdjacentHTML('beforeend', html);

  it('is false for an empty dialog host, like the one a closed p-confirmdialog leaves', () => {
    add('<p-confirmdialog><p-dialog role="alertdialog"></p-dialog></p-confirmdialog>');
    expect(hasOpenOverlay()).toBe(false);
  });

  it('is true for a dialog or popover with content', () => {
    add('<div role="dialog"><p>Not</p></div>');
    expect(hasOpenOverlay()).toBe(true);
  });

  it('is true for an open dropdown panel', () => {
    add('<div class="p-select-overlay"><ul></ul></div>');
    expect(hasOpenOverlay()).toBe(true);
  });

  it('is false for a hidden one', () => {
    add('<div role="dialog" hidden><p>Not</p></div>');
    add('<div role="dialog" style="display: none"><p>Not</p></div>');
    expect(hasOpenOverlay()).toBe(false);
  });

  it('is true for an open drawer and a shown tooltip', () => {
    add('<div class="p-drawer"><div>Kayıt</div></div>');
    expect(hasOpenOverlay()).toBe(true);
    document.body.replaceChildren();
    add('<div class="p-tooltip" role="tooltip"><div class="p-tooltip-text">Not</div></div>');
    expect(hasOpenOverlay()).toBe(true);
  });

  it('does not count the drawer itself or a tooltip when asked from inside the drawer, but does count a panel over it', () => {
    add('<div class="p-drawer" role="dialog"><div>Kayıt</div></div><div class="p-tooltip" role="tooltip"><div>Not</div></div>');
    expect(hasOpenOverlay(document, true)).toBe(false);
    add('<div class="p-select-overlay"><ul></ul></div>');
    expect(hasOpenOverlay(document, true)).toBe(true);
  });
});

import { rememberFocus } from './focus-return';

describe('rememberFocus', () => {
  afterEach(() => document.body.replaceChildren());

  const button = (label: string) => {
    const b = document.createElement('button');
    b.textContent = label;
    document.body.appendChild(b);
    return b;
  };

  it('puts focus back on what had it when it was called', () => {
    const opener = button('Sil');
    const other = button('Vazgeç');
    opener.focus();
    const restore = rememberFocus();
    other.focus();

    restore();

    expect(document.activeElement).toBe(opener);
  });

  it('does nothing when that element has left the page', () => {
    const opener = button('Sil');
    const other = button('Vazgeç');
    opener.focus();
    const restore = rememberFocus();
    other.focus();
    opener.remove();

    restore();

    expect(document.activeElement).toBe(other);
  });

  it('does nothing when nothing had focus', () => {
    const other = button('Vazgeç');
    const restore = rememberFocus();
    other.focus();

    restore();

    expect(document.activeElement).toBe(other);
  });
});

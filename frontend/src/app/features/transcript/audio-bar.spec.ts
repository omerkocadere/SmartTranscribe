import { TestBed } from '@angular/core/testing';
import { AudioBar } from './audio-bar';

describe('AudioBar', () => {
  let play: ReturnType<typeof vi.spyOn>;
  let el: HTMLElement;

  beforeEach(async () => {
    play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const fixture = TestBed.createComponent(AudioBar);
    fixture.componentRef.setInput('src', '/api/transcripts/abc/audio');
    await fixture.whenStable();
    el = fixture.nativeElement;
    document.body.appendChild(el);
  });

  afterEach(() => play.mockRestore());

  const space = (target: EventTarget) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }));

  it('Space toggles playback when nothing interactive is focused', () => {
    space(document.body);
    expect(play).toHaveBeenCalledOnce();
  });

  it('Space keeps its normal meaning on buttons and links', () => {
    const button = document.createElement('button');
    document.body.appendChild(button);
    const notCancelled = space(button);
    expect(play).not.toHaveBeenCalled();
    expect(notCancelled).toBe(true);
    button.remove();
  });

  it('has a position slider named "Kayıt konumu"', () => {
    expect(el.querySelector('p-slider input[type="range"]')!.getAttribute('aria-label')).toBe('Kayıt konumu');
  });

  it('cycles the playback rate with its button', async () => {
    const rate = el.querySelector<HTMLButtonElement>('button[aria-label="Oynatma hızı"]')!;
    expect(rate.textContent!.trim()).toBe('1×');
    rate.click();
    await vi.waitFor(() => expect(rate.textContent!.trim()).toBe('1.25×'));
  });

  it('Space keeps its normal meaning on the slider', () => {
    const notCancelled = space(el.querySelector('p-slider input[type="range"]')!);
    expect(play).not.toHaveBeenCalled();
    expect(notCancelled).toBe(true);
  });
});

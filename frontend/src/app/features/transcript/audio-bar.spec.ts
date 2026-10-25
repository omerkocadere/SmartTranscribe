import { TestBed } from '@angular/core/testing';
import { AudioBar } from './audio-bar';

describe('AudioBar', () => {
  let play: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const fixture = TestBed.createComponent(AudioBar);
    fixture.componentRef.setInput('src', '/api/transcripts/abc/audio');
    await fixture.whenStable();
    document.body.appendChild(fixture.nativeElement);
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
});

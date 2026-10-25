import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ConfirmationService, MessageService } from 'primeng/api';
import { detail } from '../../testing/fixtures';
import { SpeakerPanel } from './speaker-panel';
import { TranscriptState } from './transcript-state';

describe('SpeakerPanel', () => {
  let state: TranscriptState;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), TranscriptState, ConfirmationService, MessageService],
    });
    state = TestBed.inject(TranscriptState);
    state.load(detail());
  });

  async function render() {
    const fixture = TestBed.createComponent(SpeakerPanel);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists every speaker with its block count', async () => {
    const el = await render();
    const inputs = el.querySelectorAll<HTMLInputElement>('input');
    expect([...inputs].map(i => i.value)).toEqual(['Konuşmacı 1', 'Konuşmacı 2']);
    expect(el.textContent).toContain('1 blok');
  });

  it('renames on commit and restores a blank name', async () => {
    const el = await render();
    const [first, second] = el.querySelectorAll<HTMLInputElement>('input');

    first.value = 'Ünal Bey';
    first.dispatchEvent(new Event('change'));
    expect(state.nameOf('S1')).toBe('Ünal Bey');

    second.value = '  ';
    second.dispatchEvent(new Event('change'));
    expect(state.nameOf('S2')).toBe('Konuşmacı 2');
    expect(second.value).toBe('Konuşmacı 2');
  });
});

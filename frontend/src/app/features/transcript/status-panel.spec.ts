import { TestBed } from '@angular/core/testing';
import { FailureKind, TranscriptDetail } from '@core/api/models';
import { detail } from '../../testing/fixtures';
import { StatusPanel } from './status-panel';

function failed(kind: FailureKind, message: string): TranscriptDetail {
  return { ...detail(), status: 'failed', failureKind: kind, errorMessage: message, document: null };
}

describe('StatusPanel', () => {
  async function render(d: TranscriptDetail) {
    const fixture = TestBed.createComponent(StatusPanel);
    fixture.componentRef.setInput('detail', d);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const CHUNKED = '30 dakikalık parçalarla tekrar dene';
  const NO_DIARIZATION = 'Kişi ayrımı olmadan tekrar dene';
  const CHUNKED_HELP = 'Kaydı 30 dakikalık parçalara bölüp kişi ayrımıyla yeniden döker. Uzun kayıtlarda kişi ayrımı başarısız olduğunda işe yarar.';
  const NO_DIARIZATION_HELP = 'Kişileri ayırmadan yeniden döker; metin tek konuşmacı olarak gelir.';

  const buttonLabels = (el: HTMLElement) => [...el.querySelectorAll('button')].map(b => b.textContent!.trim());

  it('diarizationFailed on a recording longer than 30 minutes shows both retry buttons, each explained', async () => {
    const el = await render({ ...failed('diarizationFailed', 'Kişi ayrımı bu kayıtta başarısız oldu.'), durationSeconds: 1801 });
    expect(el.textContent).toContain('Kişi ayrımı bu kayıtta başarısız oldu.');
    expect(buttonLabels(el)).toEqual([CHUNKED, NO_DIARIZATION]);
    expect(el.textContent).toContain(CHUNKED_HELP);
    expect(el.textContent).toContain(NO_DIARIZATION_HELP);
  });

  it('each retry button points at its explanation with aria-describedby', async () => {
    const el = await render({ ...failed('diarizationFailed', 'x'), durationSeconds: 3600 });
    const [chunked, plain] = [...el.querySelectorAll('button')];

    expect(el.querySelector('#' + chunked.getAttribute('aria-describedby'))!.textContent!.trim()).toBe(CHUNKED_HELP);
    expect(el.querySelector('#' + plain.getAttribute('aria-describedby'))!.textContent!.trim()).toBe(NO_DIARIZATION_HELP);
  });

  it.each([1800, 334.4, null])('the 30-minute option is left out for a recording of %s seconds', async (seconds) => {
    const el = await render({ ...failed('diarizationFailed', 'x'), durationSeconds: seconds });
    expect(buttonLabels(el)).toEqual([NO_DIARIZATION]);
    expect(el.textContent).not.toContain('30 dakikalık');
    expect(el.textContent).toContain(NO_DIARIZATION_HELP);
  });

  it('transient failure offers a plain retry', async () => {
    const el = await render(failed('transient', 'Azure şu an yanıt vermiyor. Biraz sonra tekrar deneyin.'));
    expect(el.textContent).toContain('Tekrar dene');
    expect(el.textContent).not.toContain('30 dakikalık');
  });

  it('conversion failure shows no retry button', async () => {
    const el = await render(failed('conversion', 'Ses dosyası okunamadı.'));
    expect(el.querySelectorAll('button').length).toBe(0);
    expect(el.textContent).toContain('Dosyayı yeniden yükleyin.');
  });

  it('shows part progress while transcribing', async () => {
    const el = await render({ ...detail(), status: 'transcribing', partsTotal: 3, partsDone: 1, document: null });
    expect(el.textContent).toContain('Yazıya dökülüyor');
    expect(el.textContent).toContain('1/3');
  });
});

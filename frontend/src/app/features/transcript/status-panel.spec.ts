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

  it('diarizationFailed shows both retry buttons', async () => {
    const el = await render(failed('diarizationFailed', 'Kişi ayrımı bu kayıtta başarısız oldu.'));
    expect(el.textContent).toContain('Kişi ayrımı bu kayıtta başarısız oldu.');
    expect(el.textContent).toContain('30 dakikalık parçalarla tekrar dene');
    expect(el.textContent).toContain('Kişi ayrımı olmadan tekrar dene');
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

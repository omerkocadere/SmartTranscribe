import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ConfirmationService, MessageService } from 'primeng/api';
import { summary } from '../../testing/fixtures';
import { supportOverlaysInJsdom } from '../../testing/jsdom-style';
import { HomePage } from '../home/home.page';
import { RecordingsPage } from './recordings.page';

describe('RecordingsPage and the home page list', { timeout: 30_000 }, () => {
  supportOverlaysInJsdom();
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: HomePage },
          { path: 'kayitlar', component: RecordingsPage },
        ]),
        MessageService,
        ConfirmationService,
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const MANY = Array.from({ length: 30 }, (_, i) => summary('ready', { id: `k${i}`, name: `Kayıt ${i}` }));

  it('shows only the recordings and their filters, under a "Kayıtlar" heading that names the table', async () => {
    const harness = await RouterTestingHarness.create('/kayitlar');
    http.expectOne('/api/transcripts').flush(MANY);
    http.expectOne('/api/organizer').flush({ colors: [], tags: [] });
    await harness.fixture.whenStable();
    const el = harness.routeNativeElement as HTMLElement;

    expect(el.querySelector('h1')!.textContent!.trim()).toBe('Kayıtlar');
    expect(el.querySelector('table')!.getAttribute('aria-labelledby')).toBe(el.querySelector('h1')!.id);
    expect(el.querySelector('app-upload-panel')).toBeNull();
    const home = Array.from(el.querySelectorAll('a')).find((a) => a.textContent!.includes('Ana sayfa'))!;
    expect(home.getAttribute('href')).toBe('/');
    expect(el.querySelectorAll('tbody tr[data-id]')).toHaveLength(25);
  });

  it('shows the list on the home page under "Geçmiş dökümler", with a link to all recordings', async () => {
    const harness = await RouterTestingHarness.create('/');
    // The upload panel asks whether the app is set up.
    http.match('/api/health').forEach((r) => r.flush({ azureConfigured: true, ffmpegAvailable: true }));
    http.expectOne('/api/transcripts').flush(MANY);
    http.expectOne('/api/organizer').flush({ colors: [], tags: [] });
    await harness.fixture.whenStable();
    const el = harness.routeNativeElement as HTMLElement;

    expect(el.querySelector('h2#history-title')!.textContent!.trim()).toBe('Geçmiş dökümler');
    expect(el.querySelector('table')!.getAttribute('aria-labelledby')).toBe('history-title');
    expect(el.querySelectorAll('tbody tr[data-id]')).toHaveLength(25);
    const all = Array.from(el.querySelectorAll('a')).find((a) => a.textContent!.trim() === 'Tüm kayıtlar')!;
    expect(all.getAttribute('href')).toBe('/kayitlar');
  });
});

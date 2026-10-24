import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { App } from './app';

describe('App', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), MessageService, ConfirmationService],
    });
  });

  it('shows a setup banner when Azure is not configured', async () => {
    const fixture = TestBed.createComponent(App);
    TestBed.tick();
    TestBed.inject(HttpTestingController).expectOne('/api/health').flush({ azureConfigured: false, ffmpegAvailable: true });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain("Azure anahtarı ayarlanmamış. README'deki kurulum adımlarına bakın.");
  });

  it('hides the banner when Azure is configured', async () => {
    const fixture = TestBed.createComponent(App);
    TestBed.tick();
    TestBed.inject(HttpTestingController).expectOne('/api/health').flush({ azureConfigured: true, ffmpegAvailable: true });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('Azure anahtarı ayarlanmamış');
  });
});

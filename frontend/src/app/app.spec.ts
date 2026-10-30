import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { App } from './app';

@Component({ template: '' })
class ListStub {}

describe('App', () => {
  /** Lets the slow page's code arrive (or fail), the way a lazy chunk would. */
  let arrive: () => void;
  let fail: () => void;

  beforeEach(() => {
    const chunk = new Promise<typeof ListStub>((resolve, reject) => {
      arrive = () => resolve(ListStub);
      fail = () => reject(new Error('chunk'));
    });
    chunk.catch(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'kayitlar', component: ListStub },
          { path: 'hizli', component: ListStub },
          { path: 'yavas', loadComponent: () => chunk },
        ]),
        MessageService,
        ConfirmationService,
      ],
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

  it('links to the recordings list from the header, and keeps the logo on the home page', async () => {
    const fixture = TestBed.createComponent(App);
    TestBed.tick();
    TestBed.inject(HttpTestingController).expectOne('/api/health').flush({ azureConfigured: true, ffmpegAvailable: true });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('nav[aria-label="Ana gezinti"] a')!.getAttribute('href')).toBe('/kayitlar');
    expect(el.querySelector('a[aria-label="SmartTranscribe ana sayfa"]')!.getAttribute('href')).toBe('/');
  });

  it('turns the link orange on its page: the important utility beats the text color the link already has', async () => {
    const fixture = TestBed.createComponent(App);
    TestBed.tick();
    TestBed.inject(HttpTestingController).expectOne('/api/health').flush({ azureConfigured: true, ffmpegAvailable: true });
    await fixture.whenStable();
    const link = (fixture.nativeElement as HTMLElement).querySelector('nav[aria-label="Ana gezinti"] a')!;
    expect(link.classList).not.toContain('text-primary!');

    await TestBed.inject(Router).navigateByUrl('/kayitlar');
    await fixture.whenStable();

    expect(link.classList).toContain('text-primary!');
    expect(link.getAttribute('aria-current')).toBe('page');
  });

  it('leaves no unnamed, empty dialog in the page while the confirm dialog is closed', async () => {
    const fixture = TestBed.createComponent(App);
    TestBed.tick();
    TestBed.inject(HttpTestingController).expectOne('/api/health').flush({ azureConfigured: true, ffmpegAvailable: true });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('p-confirmdialog')).not.toBeNull();
    expect(el.querySelector('[role="alertdialog"], [role="dialog"]')).toBeNull();
  });
  it('names the close button of an open confirm dialog (an icon-only button has no text of its own)', async () => {
    const fixture = TestBed.createComponent(App);
    TestBed.tick();
    TestBed.inject(HttpTestingController).expectOne('/api/health').flush({ azureConfigured: true, ffmpegAvailable: true });
    await fixture.whenStable();

    TestBed.inject(ConfirmationService).confirm({ header: 'Silinsin mi?', message: 'Emin misin?' });
    fixture.detectChanges();
    await fixture.whenStable();

    const close = document.body.querySelector('.p-confirmdialog .p-dialog-close-button');
    expect(close).not.toBeNull();
    expect(close!.getAttribute('aria-label')).toBe('Kapat');
    document.body.replaceChildren();
  });

  describe('the progress bar of a page change', () => {
    const bar = (fixture: { nativeElement: HTMLElement }) => fixture.nativeElement.querySelector('p-progressbar');

    async function start() {
      vi.useFakeTimers();
      const fixture = TestBed.createComponent(App);
      TestBed.tick();
      TestBed.inject(HttpTestingController).expectOne('/api/health').flush({ azureConfigured: true, ffmpegAvailable: true });
      await vi.advanceTimersByTimeAsync(0);
      const router = TestBed.inject(Router);
      const settle = async (ms: number) => {
        await vi.advanceTimersByTimeAsync(ms);
        fixture.detectChanges();
      };
      return { fixture, router, settle };
    }
    afterEach(() => vi.useRealTimers());

    it('shows a thin indeterminate bar across the top once a change has taken 150 ms, and takes it away when the page is there', async () => {
      const { fixture, router, settle } = await start();
      expect(bar(fixture)).toBeNull();

      const navigation = router.navigateByUrl('/yavas');
      await settle(149);
      expect(bar(fixture)).toBeNull();
      await settle(1);

      const shown = bar(fixture)!;
      expect(shown).not.toBeNull();
      expect(shown.getAttribute('role')).toBe('progressbar');
      expect(shown.getAttribute('aria-label')).toBe('Sayfa yükleniyor');
      expect(shown.classList).toContain('p-progressbar-indeterminate');
      // Across the top of the window, above the page.
      expect(shown.classList).toContain('fixed');
      expect(shown.classList).toContain('top-0');

      arrive();
      await navigation;
      await settle(0);
      expect(bar(fixture)).toBeNull();
      expect(router.url).toBe('/yavas');
    });

    it('never shows for a change that is over before 150 ms', async () => {
      const { fixture, router, settle } = await start();

      await router.navigateByUrl('/hizli');
      await settle(0);
      expect(bar(fixture)).toBeNull();
      // The timer is gone with the change: nothing shows late either.
      await settle(500);
      expect(bar(fixture)).toBeNull();
      expect(router.url).toBe('/hizli');
    });

    it('goes away when a change is cancelled by another one', async () => {
      const { fixture, router, settle } = await start();
      const slow = router.navigateByUrl('/yavas');
      await settle(150);
      expect(bar(fixture)).not.toBeNull();

      await router.navigateByUrl('/hizli');
      await settle(0);
      expect(await slow).toBe(false);
      expect(bar(fixture)).toBeNull();
      await settle(500);
      expect(bar(fixture)).toBeNull();
    });

    it('goes away when a change fails', async () => {
      const { fixture, router, settle } = await start();
      const slow = router.navigateByUrl('/yavas').catch(() => 'failed');
      await settle(150);
      expect(bar(fixture)).not.toBeNull();

      fail();
      expect(await slow).toBe('failed');
      await settle(0);
      expect(bar(fixture)).toBeNull();
    });

    it('does not show for a change to the page that is already open', async () => {
      const { fixture, router, settle } = await start();
      await router.navigateByUrl('/kayitlar');
      await settle(0);

      await router.navigateByUrl('/kayitlar');
      await settle(500);
      expect(bar(fixture)).toBeNull();
    });

    it('does not start a timer that outlives the app', async () => {
      const { fixture, router } = await start();
      void router.navigateByUrl('/yavas');
      await vi.advanceTimersByTimeAsync(50);
      fixture.destroy();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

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
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: 'kayitlar', component: ListStub }]), MessageService, ConfirmationService],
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
});

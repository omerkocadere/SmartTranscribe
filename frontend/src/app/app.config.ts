import { provideHttpClient, withXhr } from '@angular/common/http';
import { registerLocaleData } from '@angular/common';
import localeTr from '@angular/common/locales/tr';
import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { PRIMENG_TR } from '@core/i18n/primeng-tr';
import { SmartPreset } from '@core/theme/smart-preset';
import { PRIMEUI_LICENSE } from '@environments/license.local';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { routes } from './app.routes';

registerLocaleData(localeTr, 'tr-TR');

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    // Angular 22 defaults to the Fetch backend, which reports no upload progress; the upload bar needs XHR.
    provideHttpClient(withXhr()),
    { provide: LOCALE_ID, useValue: 'tr-TR' },
    providePrimeNG({
      ripple: true,
      license: PRIMEUI_LICENSE,
      overlayAppendTo: 'body',
      // PrimeNG's own texts (empty lists, paginator, screen reader names) in Turkish.
      translation: PRIMENG_TR,
      theme: {
        preset: SmartPreset,
        options: {
          // The app is dark only: index.html carries class="dark" permanently.
          darkModeSelector: '.dark',
          cssLayer: { name: 'primeng', order: 'theme, base, primeng' },
        },
      },
    }),
    MessageService,
    ConfirmationService,
  ],
};

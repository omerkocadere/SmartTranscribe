import { Routes } from '@angular/router';
import { HomePage } from '@features/home/home.page';

export const routes: Routes = [
  { path: '', component: HomePage, title: 'SmartTranscribe' },
  {
    path: 'kayitlar',
    loadComponent: () => import('@features/recordings/recordings.page').then(m => m.RecordingsPage),
    title: 'Kayıtlar · SmartTranscribe',
  },
  {
    path: 't/:id',
    loadComponent: () => import('@features/transcript/transcript.page').then(m => m.TranscriptPage),
    title: 'Döküm · SmartTranscribe',
  },
  { path: '**', redirectTo: '' },
];

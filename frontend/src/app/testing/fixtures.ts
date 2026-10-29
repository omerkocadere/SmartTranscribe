import { JobStatus, TranscriptDetail, TranscriptSummary } from '@core/api/models';

export function summary(status: JobStatus, overrides: Partial<TranscriptSummary> = {}): TranscriptSummary {
  return {
    id: 'abc',
    name: 'Eli 3',
    createdAt: '2026-10-22T11:06:00+03:00',
    status,
    failureKind: null,
    errorMessage: null,
    durationSeconds: 334.4,
    estimatedCostUsd: 0.0093,
    partsTotal: 1,
    partsDone: status === 'ready' ? 1 : 0,
    settings: { diarization: true, style: 'clean', phrases: [], chunkMinutes: null },
    colorId: null,
    tagIds: [],
    note: '',
    ...overrides,
  };
}

export function detail(overrides: Partial<TranscriptDetail> = {}): TranscriptDetail {
  return {
    ...summary('ready'),
    audioUrl: '/api/transcripts/abc/audio',
    document: {
      blocks: [
        { id: 'b00001', startMs: 0, endMs: 2000, speakerKey: 'S1', text: 'Merhaba Ünal Bey.' },
        { id: 'b00002', startMs: 2500, endMs: 4000, speakerKey: 'S2', text: 'Buyurun.' },
      ],
      speakers: { S1: 'Konuşmacı 1', S2: 'Konuşmacı 2' },
      warnings: [],
    },
    ...overrides,
  };
}

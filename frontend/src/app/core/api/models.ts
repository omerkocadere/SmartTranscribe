// Mirrors the backend DTOs in backend/src/SmartTranscribe.Api/Transcripts (camelCase JSON, enums as camelCase strings).

export type JobStatus = 'queued' | 'converting' | 'transcribing' | 'ready' | 'failed';

export type FailureKind = 'diarizationFailed' | 'transient' | 'auth' | 'permanent' | 'conversion' | 'notConfigured';

export type RetryMode = 'same' | 'chunked' | 'noDiarization';

export type TranscribeStyle = 'clean' | 'verbatim';

export type ExportFormat = 'txt' | 'srt' | 'docx';

export interface TranscriptionSettings {
  diarization: boolean;
  style: TranscribeStyle;
  phrases: string[];
  chunkMinutes: number | null;
}

export interface TranscriptSummary {
  id: string;
  name: string;
  createdAt: string;
  status: JobStatus;
  failureKind: FailureKind | null;
  errorMessage: string | null;
  durationSeconds: number | null;
  estimatedCostUsd: number | null;
  partsTotal: number;
  partsDone: number;
  settings: TranscriptionSettings;
}

export interface TranscriptBlock {
  id: string;
  startMs: number;
  endMs: number;
  speakerKey: string;
  text: string;
}

export type WarningCode = 'singleSpeaker' | 'splitIntoParts' | 'noSpeech';

export interface TranscriptWarning {
  code: WarningCode;
  message: string;
}

export interface TranscriptDocument {
  blocks: TranscriptBlock[];
  speakers: Record<string, string>;
  warnings: TranscriptWarning[];
}

export interface TranscriptDetail extends TranscriptSummary {
  document: TranscriptDocument | null;
  audioUrl: string | null;
}

export interface DocumentUpdate {
  speakers: Record<string, string>;
  blocks: { id: string; speakerKey: string; text: string }[];
}

export interface UploadOptions {
  diarization: boolean;
  style: TranscribeStyle;
  phrases: string;
}

export interface Health {
  azureConfigured: boolean;
  ffmpegAvailable: boolean;
}

export const STATUS_LABELS: Record<JobStatus, string> = {
  queued: 'Kuyrukta',
  converting: 'Dönüştürülüyor',
  transcribing: 'Yazıya dökülüyor',
  ready: 'Hazır',
  failed: 'Başarısız',
};

export const IN_PROGRESS: readonly JobStatus[] = ['queued', 'converting', 'transcribing'];

export const isInProgress = (status: JobStatus) => IN_PROGRESS.includes(status);

import { JobStatus, STATUS_LABELS, TranscriptSummary } from '@core/api/models';

export type TagSeverity = 'success' | 'info' | 'warn' | 'danger' | 'secondary' | 'contrast';

/** The `p-tag` severity of each job status, in the list and in the recording drawer. */
export const STATUS_SEVERITY: Record<JobStatus, TagSeverity> = {
  queued: 'secondary',
  converting: 'info',
  transcribing: 'info',
  ready: 'success',
  failed: 'danger',
};

/** "Yazıya dökülüyor 2/5" while a recording in parts is being transcribed, else the plain label. */
export function statusText({ status, partsTotal, partsDone }: TranscriptSummary): string {
  return status === 'transcribing' && partsTotal > 1 ? `${STATUS_LABELS[status]} ${partsDone}/${partsTotal}` : STATUS_LABELS[status];
}

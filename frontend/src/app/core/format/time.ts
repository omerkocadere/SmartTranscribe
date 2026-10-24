const pad = (n: number) => String(n).padStart(2, '0');

/** "00:03:12" — same format as the backend exports (hours always shown). */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

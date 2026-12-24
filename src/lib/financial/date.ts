/**
 * Date and Time Utilities locked to Asia/Kolkata (or business configured timezone)
 */

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export function formatBusinessDate(dateInput: string | Date, timeZone = DEFAULT_TIMEZONE): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatBusinessDateTime(dateInput: string | Date, timeZone = DEFAULT_TIMEZONE): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function getTodayRangeISO(timeZone = DEFAULT_TIMEZONE): { startISO: string; endISO: string } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  // Asia/Kolkata is UTC+05:30
  const start = new Date(`${year}-${month}-${day}T00:00:00+05:30`);
  const end = new Date(`${year}-${month}-${day}T23:59:59.999+05:30`);
  return { startISO: start.toISOString(), endISO: end.toISOString() };
}

export function getTrailingDaysLabels(days: number, timeZone = DEFAULT_TIMEZONE): {
  sinceISO: string;
  labels: string[];
} {
  const nowMs = Date.now();
  const sinceISO = new Date(nowMs - (days - 1) * 86_400_000).toISOString();
  const labels: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(nowMs - i * 86_400_000);
    labels.push(
      new Intl.DateTimeFormat('en-IN', {
        timeZone,
        day: '2-digit',
        month: 'short',
      }).format(d)
    );
  }
  return { sinceISO, labels };
}

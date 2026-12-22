const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function partsOf(date: Date, options: Intl.DateTimeFormatOptions): Record<string, string> {
  const formatter = new Intl.DateTimeFormat('en-GB', options);
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }
  return parts;
}

/** "Tue, 23 Dec, 10:00 PM" in the viewer's local timezone. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  const parts = partsOf(date, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${parts.weekday}, ${parts.day} ${parts.month}, ${parts.hour}:${parts.minute} ${parts.dayPeriod}`;
}

/** "Tue, 23 Dec 2026, 10:00 PM" with the year, for title attributes and detail tables. */
export function formatDateTimeFull(iso: string): string {
  const date = new Date(iso);
  const parts = partsOf(date, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${parts.weekday}, ${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} ${parts.dayPeriod}`;
}

/** "23 Dec 2026" in local time, for compact stamp and joined dates. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  const parts = partsOf(date, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${parts.day} ${parts.month} ${parts.year}`;
}

/** "Mon, 4:12 PM" local weekday and time, used for confirmations. */
export function formatWeekdayTime(iso: string): string {
  const date = new Date(iso);
  const parts = partsOf(date, {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${parts.weekday}, ${parts.hour}:${parts.minute} ${parts.dayPeriod}`;
}

function plural(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

function positiveSpan(ms: number): string {
  if (ms < MINUTE) return 'less than a minute';
  if (ms < HOUR) return plural(Math.floor(ms / MINUTE), 'minute');
  if (ms < DAY) return plural(Math.floor(ms / HOUR), 'hour');
  return plural(Math.floor(ms / DAY), 'day');
}

/** Countdown for active work, or how long ago it closed. */
export function formatDueState(iso: string, now: Date = new Date()): string {
  const diff = new Date(iso).getTime() - now.getTime();
  if (diff > 0) return `Due in ${positiveSpan(diff)}`;
  if (diff === 0) return 'Due now';
  return `Closed ${positiveSpan(-diff)} ago`;
}

/** "Overdue by 2 days" for a pending student assignment past its due date. */
export function formatOverdueBy(iso: string, now: Date = new Date()): string {
  const diff = now.getTime() - new Date(iso).getTime();
  if (diff <= 0) return 'Due now';
  return `Overdue by ${positiveSpan(diff)}`;
}

/** "4 minutes ago" or "in 2 hours", for recent activity lists. */
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const diff = now.getTime() - new Date(iso).getTime();
  if (Math.abs(diff) < MINUTE) return 'just now';
  return diff >= 0 ? `${positiveSpan(diff)} ago` : `in ${positiveSpan(-diff)}`;
}

/** Pads a number to two digits for datetime-local values. */
function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Converts an ISO timestamp to the value format of an <input type="datetime-local">. */
export function toDatetimeLocalValue(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Interprets a datetime-local value in the browser's timezone. Returns an invalid Date when malformed. */
export function fromDatetimeLocalValue(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) return new Date(Number.NaN);
  const [, year, month, day, hour, minute, second] = match;
  const yearValue = Number(year);
  const monthValue = Number(month) - 1;
  const dayValue = Number(day);
  const hourValue = Number(hour);
  const minuteValue = Number(minute);
  const secondValue = Number(second ?? 0);
  const date = new Date(yearValue, monthValue, dayValue, hourValue, minuteValue, secondValue, 0);
  if (
    date.getFullYear() !== yearValue ||
    date.getMonth() !== monthValue ||
    date.getDate() !== dayValue ||
    date.getHours() !== hourValue ||
    date.getMinutes() !== minuteValue ||
    date.getSeconds() !== secondValue
  ) {
    return new Date(Number.NaN);
  }
  return date;
}

/** "Asia/Kolkata, GMT+5:30" for the viewer's browser. */
export function timezoneLabel(now: Date = new Date()): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const offsetMinutes = -now.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absolute = Math.abs(offsetMinutes);
  const hours = Math.floor(absolute / 60);
  const minutes = absolute % 60;
  return `${zone}, GMT${sign}${hours}${minutes === 0 ? '' : `:${pad(minutes)}`}`;
}

export function pluralize(count: number, singular: string, pluralForm?: string): string {
  return `${count} ${count === 1 ? singular : (pluralForm ?? `${singular}s`)}`;
}

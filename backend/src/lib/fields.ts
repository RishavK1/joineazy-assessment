import { z } from 'zod';

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Collapses tabs, newlines, runs of spaces and control characters into single spaces. */
export function collapseWhitespace(value: string): string {
  return value.replace(/[\s\p{Cc}]+/gu, ' ').trim();
}

export const uuidSchema = z
  .string({ error: 'This identifier is not valid.' })
  .trim()
  .regex(UUID_PATTERN, 'This identifier is not valid.')
  .transform((value) => value.toLowerCase());

export const fullNameSchema = z
  .string({ error: 'Enter your full name.' })
  .transform(collapseWhitespace)
  .pipe(
    z
      .string()
      .min(2, 'Enter your full name using 2 to 80 characters.')
      .max(80, 'Enter your full name using 2 to 80 characters.')
      .refine((value) => /\p{L}/u.test(value), 'Enter your full name using 2 to 80 characters.'),
  );

export const emailSchema = z
  .string({ error: 'Enter your email address.' })
  .trim()
  .toLowerCase()
  .max(254, 'Enter an email address with 254 characters or fewer.')
  .pipe(z.email('Enter a valid email address.'));

export const passwordSchema = z
  .string({ error: 'Enter a password.' })
  .min(8, 'Use at least 8 characters for your password.')
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= 72,
    'Use 72 bytes or fewer for your password.',
  )
  .refine((value) => value.trim().length > 0, 'Enter a password.');

export const studentCodeSchema = z
  .string({ error: 'Enter your student ID.' })
  .trim()
  .toUpperCase()
  .pipe(
    z
      .string()
      .regex(
        /^[A-Z0-9][A-Z0-9_-]{2,19}$/,
        'Use 3 to 20 letters, numbers, hyphens or underscores for the student ID.',
      ),
  );

export const groupNameSchema = z
  .string({ error: 'Enter a group name.' })
  .transform(collapseWhitespace)
  .pipe(
    z
      .string()
      .min(2, 'Use 2 to 60 characters for the group name.')
      .max(60, 'Use 2 to 60 characters for the group name.'),
  );

export const titleSchema = z
  .string({ error: 'Enter a title.' })
  .transform(collapseWhitespace)
  .pipe(
    z
      .string()
      .min(3, 'Use 3 to 120 characters for the title.')
      .max(120, 'Use 3 to 120 characters for the title.'),
  );

export const descriptionSchema = z
  .string({ error: 'Add a description.' })
  .trim()
  .min(1, 'Add a description.')
  .max(2000, 'Keep the description to 2000 characters or fewer.');

const ISO_WITH_OFFSET =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-](\d{2}):(\d{2}))$/;

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

/**
 * Checks the calendar day and clock components explicitly because Date.parse
 * rolls values such as February 30 or 24:00 forward into the next valid instant.
 */
function isValidIsoTimestamp(value: string): boolean {
  const match = ISO_WITH_OFFSET.exec(value);
  if (!match) return false;
  const [
    ,
    yearText,
    monthText,
    dayText,
    hourText,
    minuteText,
    secondText,
    offsetHour,
    offsetMinute,
  ] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = secondText === undefined ? 0 : Number(secondText);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;
  if (offsetHour !== undefined && (Number(offsetHour) > 23 || Number(offsetMinute) > 59)) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

/**
 * Accepts only ISO 8601 timestamps that carry a UTC marker or an explicit
 * offset, so a "local" string can never be silently reinterpreted by the server.
 */
export const dueDateSchema = z
  .string({ error: 'Choose a due date and time.' })
  .trim()
  .refine(isValidIsoTimestamp, 'Enter a full date and time with a time zone.')
  .transform((value) => new Date(value))
  .refine((date) => {
    const year = date.getUTCFullYear();
    return year >= 2020 && year <= 2100;
  }, 'Choose a due date between the years 2020 and 2100.');

export function isValidHttpsUrl(value: string): boolean {
  if (/\s/.test(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === 'https:' && url.hostname.length > 0 && value.length <= 2048;
}

export const onedriveLinkSchema = z
  .string({ error: 'Add the OneDrive link.' })
  .trim()
  .min(1, 'Add the OneDrive link.')
  .max(2048, 'Use a link with 2048 characters or fewer.')
  .refine(isValidHttpsUrl, 'Enter a full link that starts with https:// and has no spaces.');

export const identifierSchema = z
  .string({ error: 'Enter an email address or student ID.' })
  .trim()
  .min(3, 'Enter an email address or student ID.')
  .max(254, 'Enter an email address or student ID.');

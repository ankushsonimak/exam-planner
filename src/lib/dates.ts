const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Returns local calendar date as YYYY-MM-DD (never UTC).
 */
export function formatDateToLocalYMD(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getLocalToday(now: Date = new Date()): string {
  return formatDateToLocalYMD(now);
}

/**
 * Returns local timestamp string with local offset info (never converted to UTC Z).
 */
export function getLocalISOString(now: Date = new Date()): string {
  const offsetMin = -now.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMin);
  const offH = pad2(Math.floor(absOffset / 60));
  const offM = pad2(absOffset % 60);
  return (
    `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}` +
    `T${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}` +
    `${sign}${offH}:${offM}`
  );
}

export function isValidYMD(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

/**
 * Parses a local YYYY-MM-DD string into a local Date at midnight (00:00:00 local).
 */
export function parseLocalDate(ymd: string): Date {
  const m = DATE_RE.exec(ymd);
  if (!m) {
    throw new Error(`Invalid local date string: ${ymd}`);
  }
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function addDays(ymd: string, days: number): string {
  const d = parseLocalDate(ymd);
  d.setDate(d.getDate() + days);
  return formatDateToLocalYMD(d);
}

/**
 * Computes (toYmd - fromYmd) in whole local calendar days, ignoring DST drift.
 */
export function diffDays(fromYmd: string, toYmd: string): number {
  const a = parseLocalDate(fromYmd);
  const b = parseLocalDate(toYmd);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

/**
 * Compares two YYYY-MM-DD strings chronologically: -1, 0, or 1.
 */
export function compareYMD(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats YYYY-MM-DD as "Thu, 24 Dec".
 */
export function formatDisplayDate(ymd: string): string {
  if (!isValidYMD(ymd)) return ymd;
  const d = parseLocalDate(ymd);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/**
 * Formats YYYY-MM-DD as "24 Dec 2026".
 */
export function formatFullDate(ymd: string): string {
  if (!isValidYMD(ymd)) return ymd;
  const d = parseLocalDate(ymd);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Formats a local ISO string as readable time & date, e.g. "24 Dec, 12:30 PM".
 */
export function formatActivityTime(localIso: string): string {
  const d = new Date(localIso);
  if (Number.isNaN(d.getTime())) return localIso;
  const hours = d.getHours();
  const minutes = pad2(d.getMinutes());
  const period = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${h12}:${minutes} ${period}`;
}

/**
 * Lists every study date from today up to the day before examDate inclusive.
 */
export function getStudyDates(examDate: string, today: string = getLocalToday()): string[] {
  const count = diffDays(today, examDate);
  if (count <= 0) return [];
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    dates.push(addDays(today, i));
  }
  return dates;
}

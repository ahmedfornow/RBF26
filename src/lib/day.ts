/** The fair's day: Riyadh time (UTC+3, no DST), ending at 02:00 so a late shift stays on its own date.
 *  Reads only UTC, so the phone's timezone never matters. */
const HOUR = 3_600_000;

export const today = (now = Date.now(), addDays = 0): string =>
  new Date(now + (3 - 2 + addDays * 24) * HOUR).toISOString().slice(0, 10);

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { timeZone: 'Asia/Riyadh', ...o });
const DAY = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const STAMP = fmt({ weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const dayName = (date: string) => DAY.format(new Date(`${date}T09:00:00Z`));
export const stamp = (iso: string) => STAMP.format(new Date(iso));

export function greeting(now = Date.now()): string {
  const hour = new Date(now + 3 * HOUR).getUTCHours();
  return hour >= 4 && hour < 12 ? 'صباح الخير' : 'مساء الخير';
}

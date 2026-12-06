// Copyright (c) 2026 Srinivas Chaturvedula

/**
 * The reader's clock.
 *
 * The server runs in UTC and cannot know a reader's zone from a request, so the
 * page's script hands it over in a `tz` cookie and every time the page prints is
 * put in that zone. A request without the cookie — and every test — is a UTC
 * page, which is also the clock the timings table labels the server's own.
 */

/** `YYYY-MM-DD` for the day `at` falls on in `zone`. */
export function dayIn(zone: string, at: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** The month `YYYY-MM` a `YYYY-MM-DD` day sits in. */
export function monthIn(day: string): string {
  return day.slice(0, 7);
}

/** The UTC offset `zone` has at `at`, in minutes: `GMT-6` is -360. */
function offsetIn(zone: string, at: Date): number {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  const match = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(name);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return match[1] === '-' ? -minutes : minutes;
}

/**
 * The instant of midnight at the start of a `YYYY-MM-DD` in `zone`.
 *
 * The offset is read at noon and again at the guess, because a daylight saving
 * change can move it between the two readings and noon is never the day's edge.
 */
export function midnightIn(zone: string, day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  const noon = Date.UTC(year, month - 1, date, 12);
  const start = Date.UTC(year, month - 1, date);
  const guess = start - offsetIn(zone, new Date(noon)) * 60_000;
  return new Date(start - offsetIn(zone, new Date(guess)) * 60_000);
}

/**
 * The zone a request asks for: the `tz` cookie, or UTC when it is missing or
 * not a zone this runtime knows.
 */
export function readZone(header: string | undefined): string {
  const match = /(?:^|;\s*)tz=([^;]*)/.exec(header ?? '');
  try {
    const zone = match ? decodeURIComponent(match[1]) : 'UTC';
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return 'UTC';
  }
}

// Copyright (c) 2026 Srinivas Chaturvedula

import { describe, expect, it } from 'vitest';

import { dayIn, midnightIn, monthIn, readZone } from '../src/timezone.js';

describe('the reader’s clock', () => {
  it('names the day an instant falls on in a zone', () => {
    expect(dayIn('UTC', new Date('2026-12-05T23:59:59Z'))).toBe('2026-12-05');
    expect(dayIn('UTC', new Date('2026-12-06T00:00:00Z'))).toBe('2026-12-06');
    // The same instant, an evening in Chicago and a morning in Kolkata.
    expect(dayIn('America/Chicago', new Date('2026-12-06T02:00:00Z'))).toBe('2026-12-05');
    expect(dayIn('Asia/Kolkata', new Date('2026-12-05T20:00:00Z'))).toBe('2026-12-06');
  });

  it('starts a day at that zone’s midnight, not the server’s', () => {
    expect(midnightIn('UTC', '2026-12-05').toISOString()).toBe('2026-12-05T00:00:00.000Z');
    expect(midnightIn('America/Chicago', '2026-12-05').toISOString()).toBe('2026-12-05T06:00:00.000Z');
    expect(midnightIn('Asia/Kolkata', '2026-12-05').toISOString()).toBe('2026-12-04T18:30:00.000Z');
  });

  it('follows a daylight saving change', () => {
    // July is CDT (UTC-5), December is CST (UTC-6): the same date, an hour
    // apart on the wall clock, is an hour apart in the instant too.
    expect(midnightIn('America/Chicago', '2026-07-04').toISOString()).toBe('2026-07-04T05:00:00.000Z');
    expect(midnightIn('America/Chicago', '2026-12-05').toISOString()).toBe('2026-12-05T06:00:00.000Z');
  });

  it('keeps the month of a day', () => {
    expect(monthIn('2026-12-05')).toBe('2026-12');
    expect(monthIn('2026-01-31')).toBe('2026-01');
  });

  it('takes the zone from the cookie, or UTC when it cannot', () => {
    expect(readZone(undefined)).toBe('UTC');
    expect(readZone('a=1; tz=America%2FChicago; b=2')).toBe('America/Chicago');
    expect(readZone('tz=Europe%2FLondon')).toBe('Europe/London');
    // A zone this runtime does not know is not a page in that zone.
    expect(readZone('tz=Mars%2FOlympus')).toBe('UTC');
    // A cookie that does not decode is not an error the page dies of.
    expect(readZone('tz=%E0%A4%A')).toBe('UTC');
  });
});

// Copyright (c) 2026 Srinivas Chaturvedula

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createServer, type SnowtestServer } from '../src/server.js';

interface ApiResult {
  status: number;
  body: { data?: unknown[][]; message?: string; code?: string };
}

async function sql(server: SnowtestServer, statement: string): Promise<ApiResult> {
  const response = await server.app.request('/api/v2/statements', {
    method: 'POST',
    headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ statement }),
  });
  return { status: response.status, body: (await response.json()) as ApiResult['body'] };
}

async function rows(server: SnowtestServer, statement: string): Promise<unknown[][]> {
  const result = await sql(server, statement);
  if (result.status !== 200) throw new Error(`${statement}: ${result.body.message}`);
  return result.body.data ?? [];
}

describe('query history (in memory)', () => {
  let server: SnowtestServer;
  beforeAll(async () => {
    server = await createServer({ dataDir: null });
  });
  afterAll(async () => {
    await server?.close();
  });

  it('notes a successful statement where Snowflake keeps account usage', async () => {
    expect((await sql(server, 'SELECT 1 AS ONE')).status).toBe(200);

    const history = await rows(
      server,
      `SELECT query_text, total_elapsed_time, execution_status, rows_produced,
              query_type, user_name, warehouse_name, warehouse_size
       FROM SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY
       WHERE query_text = 'SELECT 1 AS ONE'`,
    );
    expect(history.length).toBe(1);
    const [text, elapsed, status, produced, type, user, warehouse, size] = history[0];
    expect(text).toBe('SELECT 1 AS ONE');
    expect(status).toBe('SUCCESS');
    expect(type).toBe('SELECT');
    // BIGINT rides the wire as text, the way Snowflake encodes NUMBER.
    expect(Number(produced)).toBe(1);
    expect(Number.isFinite(Number(elapsed))).toBe(true);
    expect(Number(elapsed)).toBeGreaterThanOrEqual(0);
    expect(String(user).length).toBeGreaterThan(0);
    expect(String(warehouse).length).toBeGreaterThan(0);
    expect(size).not.toBeNull();
  });

  it('notes a failed statement with the error it was given', async () => {
    const failed = await sql(server, 'SELECT * FROM NO_SUCH_TABLE_HERE');
    expect(failed.status).not.toBe(200);

    const history = await rows(
      server,
      `SELECT execution_status, error_code, error_message
       FROM SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY
       WHERE query_text LIKE 'SELECT * FROM NO_SUCH_TABLE_HERE%'`,
    );
    expect(history.length).toBe(1);
    expect(history[0][0]).toBe('FAIL');
    expect(String(history[0][1]).length).toBeGreaterThan(0);
    expect(String(history[0][2])).toContain('NO_SUCH_TABLE_HERE');
  });

  it('empties only when asked, and nothing prunes it on the way', async () => {
    expect((await sql(server, 'SELECT 3 AS THREE')).status).toBe(200);
    const kept = await rows(server, 'SELECT count(*) FROM SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY');
    expect(Number(kept[0][0])).toBeGreaterThan(1);

    const cleared = await server.app.request('/_snowtest/queries/clear', { method: 'POST' });
    expect(cleared.status).toBe(200);
    expect(Number(((await cleared.json()) as { cleared: number }).cleared)).toBeGreaterThan(1);

    // The count below runs against the emptied table, and its own row lands after it.
    const after = await rows(server, 'SELECT count(*) FROM SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY');
    expect(Number(after[0][0])).toBe(0);
  });

  it('counts every statement it saw, newest first', async () => {
    const before = await rows(server, 'SELECT count(*) FROM SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY');
    expect((await sql(server, 'SELECT 5 AS FIVE')).status).toBe(200);
    const after = await rows(server, 'SELECT count(*) FROM SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY');
    expect(Number(after[0][0])).toBe(Number(before[0][0]) + 2);

    const newest = await rows(
      server,
      `SELECT query_text FROM SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY ORDER BY query_id DESC LIMIT 2`,
    );
    expect(newest[0][0]).toBe('SELECT count(*) FROM SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY');
    expect(newest[1][0]).toBe('SELECT 5 AS FIVE');
  });
});

describe('query history (persisted)', () => {
  it('survives a restart, and its file never comes back as a user database', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'snowtest-history-'));
    try {
      const first = await createServer({ dataDir });
      await rows(first, 'SELECT 42 AS MARKER');
      await first.close();

      const second = await createServer({ dataDir });
      const found = await rows(
        second,
        `SELECT query_text FROM SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY WHERE query_text = 'SELECT 42 AS MARKER'`,
      );
      expect(found.length).toBe(1);

      const databases = await rows(second, 'SHOW DATABASES');
      expect(JSON.stringify(databases)).not.toContain('query_history');
      await second.close();
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });
});

describe('timings chart and the hour filter', () => {
  let server: SnowtestServer;

  const page = async (path: string): Promise<string> => (await server.app.request(path)).text();
  /** One rect per bucket; the count is what the window controls. */
  const buckets = (html: string): number => (html.match(/class="hit"/g) ?? []).length;

  beforeAll(async () => {
    server = await createServer({ dataDir: null });
  });
  afterAll(async () => {
    await server?.close();
  });

  it('draws today, and says it is today', async () => {
    expect((await sql(server, 'SELECT 1 AS CHART_MARKER')).status).toBe(200);

    const html = await page('/');
    expect(buckets(html)).toBe(24);
    expect(html).toContain('Statements per hour');
    // The head counts today, named as today, and its hour labels carry minutes.
    expect(html).toContain('1 statement today');
    expect(html).toMatch(/data-hour-at="[^"]+"[^>]*>\d\d:\d\d</);
    // The head names the date it shows, and the calendar comes before it.
    expect(html).toContain('class="selectedday">Today<');
    expect(html.indexOf('data-open="days-dialog"')).toBeLessThan(html.indexOf('class="selectedday"'));
  });

  it('draws a day whatever window the URL asks for', async () => {
    // The windows are gone from the page, so `window=` changes nothing: every
    // value draws the 24 hours of the day the chart shows, today by default.
    for (const window of [1, 3, 6, 24, 168, 720, 999]) {
      expect(buckets(await page(`/?window=${window}`))).toBe(24);
    }
    // Nothing draws a divider for a day on the axis any more.
    expect((await page('/')).includes('class="daymark"')).toBe(false);
  });

  it('narrows the table to the hour that was clicked', async () => {
    const from = new Date();
    from.setMinutes(0, 0, 0);
    const to = new Date(from.getTime() + 3_600_000);

    const html = await page(`/?from=${from.toISOString()}&to=${to.toISOString()}`);
    expect(html).toContain('CHART_MARKER');
    expect(html).toContain('class="chip"');
  });

  it('says the hour is empty instead of showing an older statement', async () => {
    const html = await page('/?from=2001-01-01T00:00:00.000Z&to=2001-01-01T01:00:00.000Z');
    expect(html).toContain('No statements in this hour.');
    expect(html).not.toContain('CHART_MARKER');
    expect(html).toContain('class="chip"');
  });

  it('ignores a range it cannot read', async () => {
    const html = await page('/?from=yesterday&to=tomorrow');
    expect(html).toContain('CHART_MARKER');
    expect(html).not.toContain('class="chip"');
  });

  it('draws no line when nothing is timed yet', async () => {
    const empty = await createServer({ dataDir: null });
    try {
      const html = await (await empty.app.request('/')).text();
      expect(buckets(html)).toBe(0);
      expect(html).toContain('Nothing is timed for Today yet');
    } finally {
      await empty.close();
    }
  });
});

describe('the day picker', () => {
  let server: SnowtestServer;

  const page = async (path: string): Promise<string> => (await server.app.request(path)).text();
  const buckets = (html: string): number => (html.match(/class="hit"/g) ?? []).length;

  beforeAll(async () => {
    server = await createServer({ dataDir: null });
    // A statement from before this server started, written the way the
    // interceptor writes one. Days are the page's clock, not UTC midnight.
    await server.engine.queryOnAdmin(
      `WITH n AS (SELECT nextval('SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY_SEQ') AS v)
       INSERT INTO SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY
         (query_id, query_text, database_name, schema_name, query_type, session_id,
          user_name, role_name, warehouse_name, warehouse_size, execution_status,
          error_code, error_message, start_time, end_time, total_elapsed_time, rows_produced)
       SELECT v, 'SELECT 9001 AS DAY_MARKER', 'SNOWTEST', 'PUBLIC', 'SELECT', 1,
              'T', 'SYSADMIN', 'SNOWTEST_WH', 'XSMALL', 'SUCCESS',
              NULL, NULL, TIMESTAMP '2026-11-20 10:15:00', TIMESTAMP '2026-11-20 10:15:01',
              1, 1
       FROM n`,
    );
    // September, so October holds no day at all: the gap the arrows skip over.
    await server.engine.queryOnAdmin(
      `WITH n AS (SELECT nextval('SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY_SEQ') AS v)
       INSERT INTO SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY
         (query_id, query_text, database_name, schema_name, query_type, session_id,
          user_name, role_name, warehouse_name, warehouse_size, execution_status,
          error_code, error_message, start_time, end_time, total_elapsed_time, rows_produced)
       SELECT v, 'SELECT 9000 AS GAP_MARKER', 'SNOWTEST', 'PUBLIC', 'SELECT', 1,
              'T', 'SYSADMIN', 'SNOWTEST_WH', 'XSMALL', 'SUCCESS',
              NULL, NULL, TIMESTAMP '2026-09-30 09:00:00', TIMESTAMP '2026-09-30 09:00:01',
              1, 1
       FROM n`,
    );
    await sql(server, 'SELECT 2 AS NOW_MARKER');
  });
  afterAll(async () => {
    await server?.close();
  });

  it('keeps the calendar in a dialog behind the last window link', async () => {
    const html = await page('/');
    // The icon is the control, the dialog is what it opens: no second copy of
    // the grid is rendered beside it.
    expect(html).toContain('data-open="days-dialog"');
    expect(html).toContain('id="days-dialog"');
    expect(html).toContain('aria-labelledby="days-title"');
    expect((html.match(/class="daypicker"/g) ?? []).length).toBe(1);
  });

  it('pages the dialog in place instead of closing it', async () => {
    const html = await page('/?month=2026-12');
    // The arrows stay plain links for the script-off path, and the page swaps
    // the grid in place so the dialog stays open when the script is on. The way
    // back says which way it goes, so the label can be rebuilt in the reader's
    // language rather than sniffed out of the server's English.
    expect(html).toContain('#days-dialog .daypicker');
    expect(html).toContain('current.replaceWith(next)');
    expect(html).toContain('data-arrow="previous"');
  });

  it('tints today in the grid, and only today', async () => {
    const html = await page('/');
    // One cell carries the wash, and it carries today's number: the picked day
    // is the cell the grid fills, so today cannot take its place.
    expect((html.match(/<td data-today>/g) ?? []).length).toBe(1);
    const marked = html.match(/<td data-today>(.*?)<\/td>/);
    // A request without the `tz` cookie is a UTC page.
    expect(marked?.[1]).toContain(`>${new Date().getUTCDate()}<`);
  });

  it('counts days in the clock the request carries', async () => {
    // The page's script hands the browser's zone over in this cookie, so the
    // day it tints is that clock's; otherwise a reader west of UTC in the
    // evening is tinted tomorrow.
    const zone = 'America/Chicago';
    const html = await (await server.app.request('/', { headers: { Cookie: `tz=${zone}` } })).text();
    const expected = Number(
      new Intl.DateTimeFormat('en-US', { timeZone: zone, day: 'numeric' }).format(new Date()),
    );
    const marked = html.match(/<td data-today>(.*?)<\/td>/);
    expect(marked?.[1]).toContain(`>${expected}<`);
  });

  it('opens the calendar after a refresh swaps the timings body', async () => {
    const html = await page('/');
    // A refresh replaces `timings-body`, so the calendar button inside it is a
    // new element: the page hears every open, close and arrow from the document
    // rather than binding to the elements a swap removes.
    expect(html).toContain("closest('[data-open]')");
    expect(html).toContain("closest('#days-dialog .dayarrow[href]')");
    expect(html).toContain("closest('.modal [data-close]')");
    expect(html).toContain("document.addEventListener(\n    'toggle',");
    expect(html).not.toContain("button.addEventListener('click', () => dialog.showModal())");
  });

  it('ignores a day that holds nothing, and a day that is not one', async () => {
    // A day the picker cannot offer is not a filter: the page falls back to
    // today rather than showing a day it cannot name.
    for (const day of ['2026-11-19', '2026-02-30', '2026-13-01', '2026-1-5', 'yesterday']) {
      const html = await page(`/?day=${day}`);
      expect(html, day).toContain('class="selectedday">Today<');
    }
  });

  it('ignores a month that is not one', async () => {
    for (const month of ['2026-13', '2026-00', '2026', 'december']) {
      const html = await page(`/?month=${month}`);
      expect(html, month).toContain('class="selectedday">Today<');
      expect(html, month).toContain('class="daypicker"');
    }
  });

  it('narrows to the day in the clock the cookie carries', async () => {
    // An evening in Chicago is already the next day in UTC: that day's number
    // holds the statement in the page's clock and does not in the server's.
    await server.engine.queryOnAdmin(
      `WITH n AS (SELECT nextval('SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY_SEQ') AS v)
       INSERT INTO SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY
         (query_id, query_text, database_name, schema_name, query_type, session_id,
          user_name, role_name, warehouse_name, warehouse_size, execution_status,
          error_code, error_message, start_time, end_time, total_elapsed_time, rows_produced)
       SELECT v, 'SELECT 9002 AS LATE_MARKER', 'SNOWTEST', 'PUBLIC', 'SELECT', 1,
              'T', 'SYSADMIN', 'SNOWTEST_WH', 'XSMALL', 'SUCCESS',
              NULL, NULL, TIMESTAMP '2026-11-21 02:00:00', TIMESTAMP '2026-11-21 02:00:01',
              1, 1
       FROM n`,
    );
    const chicago = await (
      await server.app.request('/?day=2026-11-20', { headers: { Cookie: 'tz=America/Chicago' } })
    ).text();
    expect(chicago).toContain('LATE_MARKER');
    const utc = await page('/?day=2026-11-20');
    expect(utc).not.toContain('LATE_MARKER');
  });

  it('offers only the days that hold statements', async () => {
    const html = await page('/?month=2026-11');
    expect(html).toContain('class="daypicker"');
    expect(html).toContain('?day=2026-11-20');
    // The 19th holds nothing, so it is a number rather than a link.
    expect(html).not.toContain('?day=2026-11-19');
    expect(html).toContain('your clock');
  });

  it('pages only between the months that hold days', async () => {
    // December holds today and nothing after it: the arrow forward is drawn but
    // dimmed, where it used to page into a January no day covers.
    const december = await page('/?month=2026-12');
    expect(december).toContain('class="dayarrow off" title="No statements after this month"');
    // September holds the oldest day, so its arrow back is the dimmed one.
    const september = await page('/?month=2026-09');
    expect(september).toContain('class="dayarrow off" title="No statements before this month"');
  });

  it('skips over a month that holds no day', async () => {
    // September and November hold a day, October holds none: an arrow goes to
    // the nearest month that has one instead of stopping on an empty grid.
    const november = await page('/?month=2026-11');
    expect(november).toContain('?month=2026-09');
    expect(november).toContain('?month=2026-12');
    expect(november).not.toContain('?month=2026-10');
    expect(november).toContain('Previous month with statements — September 2026');
    expect(november).toContain('Next month with statements — December 2026');
    // The way forward says which way it goes, so the script rebuilds its label.
    expect(november).toContain('data-arrow="next"');
    // Even the empty October, reached only by typing it, leads out to the months
    // that do hold a day: back to September, forward to November.
    const october = await page('/?month=2026-10');
    expect(october).toContain('?month=2026-09');
    expect(october).toContain('?month=2026-11');
    expect(october).not.toContain('?month=2026-10');
  });

  it('narrows the table and the chart to the day that was picked', async () => {
    const html = await page('/?day=2026-11-20');
    expect(html).toContain('DAY_MARKER');
    expect(html).not.toContain('NOW_MARKER');
    // The date lives in the chart's head now, and the browser names it: the
    // server hands over the day, the reader's locale prints it.
    expect(html).toContain('class="selectedday" data-day="2026-11-20"');
    expect(html).toContain('toLocaleDateString');
    // The head's count is the cell's count: the same day list feeds both.
    const head = html.match(/class="daycount">(\d+) statement/);
    // The date beside the count already names the day: no "that day" on top.
    expect(html).not.toContain('that day');
    // The count comes before the calendar and the date it shows, not after the
    // title with a dash in between.
    expect(html.indexOf('class="daycount"')).toBeLessThan(html.indexOf('data-open="days-dialog"'));
    const cell = html.match(/title="(\d+) statement\(s\) on Nov 20, 2026"/);
    expect(head?.[1]).toBeDefined();
    expect(head?.[1]).toBe(cell?.[1]);
    expect(buckets(html)).toBe(24);
  });

  it('ignores a day nothing started on', async () => {
    const html = await page('/?day=2026-11-19');
    expect(html).not.toContain('class="chip"');
    expect(html).toContain('NOW_MARKER');
  });

  it('offers a way back to today from a picked day', async () => {
    const html = await page('/?day=2026-11-20');
    // Back to today is the page without the day, so one link is enough.
    const back = html.match(/class="dayclear" href="([^"]+)"/);
    expect(back?.[1]).toBe('/#timings');
    // Today's own head carries no such link: it is already the day it shows.
    expect((await page('/')).includes('class="dayclear"')).toBe(false);
  });
});

describe('fidelity in the timings table', () => {
  let server: SnowtestServer;
  beforeAll(async () => {
    server = await createServer({ dataDir: null });
  });
  afterAll(async () => {
    await server?.close();
  });

  it('writes the verdict with the row, and NULL when no model sent it', async () => {
    const statement = `/* {"app": "dbt", "node_id": "model.demo.orders"} */ SELECT CONVERT_TIMEZONE('UTC', CURRENT_TIMESTAMP) AS TS`;
    expect((await sql(server, statement)).status).toBe(200);

    const model = await rows(
      server,
      `SELECT fidelity FROM SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY
       WHERE query_text LIKE '%CONVERT_TIMEZONE%'`,
    );
    expect(String(model[0][0])).toBe('approximate: CURRENT_TIMESTAMP, CONVERT_TIMEZONE');

    await rows(server, 'SELECT 7 AS PLAIN_TRAFFIC');
    const plain = await rows(
      server,
      `SELECT fidelity FROM SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY
       WHERE query_text = 'SELECT 7 AS PLAIN_TRAFFIC'`,
    );
    expect(plain[0][0]).toBeNull();
  });

  it('shows the verdict as a chip on the landing page', async () => {
    const html = await (await server.app.request('/')).text();
    expect(html).toContain('<th scope="col">Fidelity</th>');
    expect(html).toContain('pill-partial');
    expect(html).toContain('approximate');
  });

  it('offers a rows dropdown, and "only dbt models" hides everything else', async () => {
    const all = await (await server.app.request('/')).text();
    expect(all).toContain('All statements');
    expect(all).toContain('Only statements from dbt models');
    expect(all).toContain('PLAIN_TRAFFIC');

    const modelsOnly = await (await server.app.request('/?fidelity=model')).text();
    expect(modelsOnly).toContain('CONVERT_TIMEZONE');
    expect(modelsOnly).not.toContain('PLAIN_TRAFFIC');
    expect(modelsOnly).toContain('came from a dbt model');
  });

  it('carries the choice through the hour links instead of resetting it', async () => {
    const from = new Date();
    from.setMinutes(0, 0, 0);
    const to = new Date(from.getTime() + 3_600_000);
    const html = await (
      await server.app.request(
        `/?fidelity=model&from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
      )
    ).text();

    // The dropdown still says "only dbt models"...
    expect(html).toContain('value="model" selected');
    // ...the chart's hour links keep it, and the chip's clear link keeps it too.
    expect(html).toContain('fidelity=model#timings');
    expect(html).toContain('fidelity=model&from=');
  });
});

describe('how much of the table one page shows', () => {
  let server: SnowtestServer;

  /** The rows the timings table rendered. */
  const rowsOn = (html: string): number => (html.match(/<tr><td data-at=/g) ?? []).length;

  beforeAll(async () => {
    server = await createServer({ dataDir: null });
    // More than one page, so "50 by default, all of an hour" is observable.
    for (let i = 0; i < 55; i += 1) {
      expect((await sql(server, `SELECT ${i} AS BULK`)).status).toBe(200);
    }
  });
  afterAll(async () => {
    await server?.close();
  });

  it('shows the latest 50 by default', async () => {
    const html = await (await server.app.request('/')).text();
    expect(rowsOn(html)).toBe(50);
    expect(html).toContain('the latest 50 below');
  });

  it('shows the whole hour once a timeslot is selected', async () => {
    const from = new Date();
    from.setMinutes(0, 0, 0);
    const to = new Date(from.getTime() + 2 * 3_600_000);

    const html = await (
      await server.app.request(`/?from=${from.toISOString()}&to=${to.toISOString()}`)
    ).text();
    expect(rowsOn(html)).toBe(55);
    expect(html).toContain('all of them below');
  });
});

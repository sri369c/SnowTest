// Copyright (c) 2026 Srinivas Chaturvedula

/**
 * The page served at `/`.
 *
 * A stub that only answers protocol endpoints is hard to approach: you have to
 * read the README before you know what to point at it. This page is the
 * five-second version — what the process is, the values to connect with, and
 * the limits worth knowing before trusting it.
 *
 * The "what it speaks" summary is derived from the operations table rather than
 * written here, so the overview cannot advertise more than the reference lists.
 */

import type { SnowtestConfig } from '../config/server-config.js';
import { dayIn, monthIn } from '../timezone.js';
import { LANDING_SURFACES } from './operations.js';
import { escapeHtml, renderPage, renderTabs } from './page.js';

/** Catalog and session snapshot shown on the landing page. */
export interface HomeSchemaState {
  name: string;
  tables: number;
  views: number;
}

export interface HomeDatabaseState {
  name: string;
  schemas: HomeSchemaState[];
}

export interface HomeSessionState {
  user: string;
  database: string | null;
  schema: string | null;
  role: string;
  createdAt: Date;
}

/** A statement the server timed, as the landing page lists it. */
export interface HomeQueryState {
  queryText: string;
  startedAt: Date;
  elapsedMs: number;
  rowsProduced: number;
  status: string;
  user: string;
  /** The translation verdict, when the server recorded one. */
  fidelity?: string | null;
}

/** Hourly statement counts behind the timings chart. */
export interface HomeVolumeState {
  from: Date;
  to: Date;
  total: number;
  buckets: Array<{ start: Date; statements: number }>;
}

/** The hour the timings table has been narrowed to. */
export interface HomeFilterState {
  from: Date;
  to: Date;
  /** Statements in that hour, even when the table below shows only the newest of them. */
  statements: number;
}

/** One day the timings table can be narrowed to, and what it holds. */
export interface HomeDayState {
  /** `YYYY-MM-DD`, in the page's clock. */
  day: string;
  statements: number;
}

export interface HomeState {
  databases: HomeDatabaseState[];
  warehouses: string[];
  roles: string[];
  stages: number;
  sessions: HomeSessionState[];
  queries: HomeQueryState[];
  /** Statements in the timings table, not just the ones the page lists. */
  queryCount: number;
  /** True when the rows dropdown is set to statements a dbt model sent. */
  fidelityOnly?: boolean;
  /** Hourly counts for the chart; null when the table could not be read. */
  volume?: HomeVolumeState | null;
  /** Set when a bar was clicked, so the table shows that hour only. */
  filter?: HomeFilterState | null;
  /** Set when a day was picked, so the table and the chart show that day only. */
  day?: string | null;
  /** The days that hold statements, for the day picker. */
  days?: HomeDayState[];
  /** The month the day picker is showing, as `YYYY-MM`. */
  month?: string | null;
  /** The reader's clock, e.g. `America/Chicago`; UTC without the cookie. */
  zone?: string;
  /** `YYYY-MM-DD` today in that clock; worked out from `zone` when absent. */
  today?: string;
  /** What a clear just did, carried across the reload that follows it. */
  notice?: { kind: 'timings' | 'reset' | 'seed'; text: string } | null;
}

/** Home's tabs; the catalog browser repeats them as links, with Live state current. */
export const HOME_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'live', label: 'Live state' },
  { id: 'connect', label: 'Connect' },
  { id: 'speaks', label: 'What it speaks' },
  { id: 'control', label: 'Control plane' },
  { id: 'timings', label: 'Query timings' },
  { id: 'clear', label: 'Clear Data' },
] as const;

const REFRESH_ICON =
  '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 3a5 5 0 1 0 4.546 2.914.5.5 0 1 1 .908-.418A6 6 0 1 1 8 2v1z"/><path d="M8 4.466V.534a.25.25 0 0 1 .41-.192l2.36 1.966a.25.25 0 0 1 0 .384L8.41 4.658A.25.25 0 0 1 8 4.466z"/></svg>';

const CALENDAR_ICON =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><rect x="2" y="3.25" width="12" height="10.75" rx="1.5"/><path d="M5 1.5v3M11 1.5v3M2 6.5h12"/></svg>';

// One script for every refresh button on the page: `data-refresh` names the region
// to swap, and the stamp beside the button shows when it last ran. A failure is
// shown, never left looking current.
const REFRESH_SCRIPT = `<script>
(() => {
  for (const button of document.querySelectorAll('[data-refresh]')) {
    const body = button.dataset.refresh;
    const at = button.parentElement.querySelector('[data-stamp]');
    const stamp = () => { at.textContent = 'updated ' + new Date().toLocaleTimeString(); };
    stamp();
    button.addEventListener('click', async () => {
      button.classList.add('busy');
      button.classList.remove('err');
      button.disabled = true;
      try {
        const response = await fetch(location.pathname + location.search, { cache: 'no-store' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
        const fresh = doc.getElementById(body);
        if (!fresh) throw new Error(body + ' missing from response');
        document.getElementById(body).replaceWith(fresh);
        // The new copy is server time until the browser relabels it.
        if (window.snowtestRelabel) window.snowtestRelabel();
        stamp();
      } catch (error) {
        button.classList.add('err');
        at.textContent = 'refresh failed: ' + error.message;
      } finally {
        button.classList.remove('busy');
        button.disabled = false;
      }
    });
  }
})();
</script>`;

// Hovering reads the count off the bar; a click follows the link the server built.
// Delegated from the document, so a bar inside a refreshed `timings-body` works
// without anything being re-bound.
const CHART_SCRIPT = `<script>
(() => {
  const tooltip = () => document.getElementById('chart-tip');
  const hide = () => { const node = tooltip(); if (node) node.hidden = true; };
  const show = (hit) => {
    const node = tooltip();
    const svg = hit.ownerSVGElement;
    if (!node || !svg) return;
    const box = svg.getBoundingClientRect();
    const wrap = svg.parentElement.getBoundingClientRect();
    const left = box.left - wrap.left + (Number(hit.dataset.cx) / Number(svg.dataset.width)) * box.width;
    const top = box.top - wrap.top + (Number(hit.dataset.cy) / Number(svg.dataset.height)) * box.height;
    node.textContent = hit.dataset.label + ' · ' + hit.dataset.count
      + (hit.dataset.count === '1' ? ' statement' : ' statements');
    node.style.left = Math.min(Math.max(left, 68), wrap.width - 68) + 'px';
    node.style.top = (top - 6) + 'px';
    node.hidden = false;
  };
  const bar = (event) => (event.target instanceof Element ? event.target.closest('.hit') : null);
  document.addEventListener('mouseover', (event) => { const hit = bar(event); if (hit) show(hit); });
  document.addEventListener('mouseout', (event) => { if (bar(event)) hide(); });
  document.addEventListener('focusin', (event) => { const hit = bar(event); if (hit) show(hit); });
  document.addEventListener('focusout', hide);
  document.addEventListener('click', (event) => {
    const hit = bar(event);
    if (hit) location.assign(hit.dataset.href);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const hit = bar(event);
    if (!hit) return;
    event.preventDefault();
    location.assign(hit.dataset.href);
  });
  // A bar is a link, and #timings is a tab name, not an element to land on —
  // so arriving from one would otherwise start at the top of the page. Wait for
  // load, because the tab script hides the other panels and moves this one up.
  addEventListener('load', () => {
    if (location.hash !== '#timings') return;
    const chart = document.getElementById('timings-chart');
    if (chart) chart.scrollIntoView({ block: 'start' });
  });
})();
</script>`;

// The page is rendered on the server, which knows its own zone and not the
// reader's, so every time it prints carries the instant it stands for. This
// relabels them in the browser's zone — table cells in full, chart ticks and the
// hour filter as `HH:MM` — and is exported so a refreshed body gets the same
// treatment. Nothing about the data depends on it: a filter is an instant, so
// clicking a bar means the same hour whatever the label says.
const TIMES_SCRIPT = `<script>
(() => {
  const pad = (n) => String(n).padStart(2, '0');
  const hourOf = (iso) => { const at = new Date(iso); return pad(at.getHours()) + ':' + pad(at.getMinutes()); };
  const fullOf = (iso) => {
    const at = new Date(iso);
    let zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    try {
      zone = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
        .formatToParts(at).find((part) => part.type === 'timeZoneName')?.value || zone;
    } catch {}
    return at.getFullYear() + '-' + pad(at.getMonth() + 1) + '-' + pad(at.getDate())
      + ' ' + pad(at.getHours()) + ':' + pad(at.getMinutes()) + ':' + pad(at.getSeconds()) + ' ' + zone;
  };
  // A day or a month is selected on the server and named here, the way a stamp
  // is: toLocaleDateString is the reader's locale, which the server is not
  // handed and does not pretend to print.
  const nameOf = (iso, options) => {
    const [year, month, date] = iso.split('-').map(Number);
    return new Date(year, month - 1, date || 1).toLocaleDateString(undefined, options);
  };
  const dayOf = (iso) => nameOf(iso, { month: 'short', day: 'numeric', year: 'numeric' });
  const monthOf = (key) => nameOf(key, { month: 'long', year: 'numeric' });
  const relabel = () => {
    for (const node of document.querySelectorAll('[data-at]')) node.textContent = fullOf(node.dataset.at);
    for (const node of document.querySelectorAll('[data-day]')) node.textContent = dayOf(node.dataset.day);
    for (const node of document.querySelectorAll('[data-month-at]')) node.textContent = monthOf(node.dataset.monthAt);
    for (const node of document.querySelectorAll('[data-day-cell]')) {
      node.title = node.dataset.count + ' statement(s) on ' + dayOf(node.dataset.dayCell);
    }
    for (const node of document.querySelectorAll('[data-month-title]')) {
      const label = (node.dataset.arrow === 'previous' ? 'Previous' : 'Next')
        + ' month with statements — ' + monthOf(node.dataset.monthTitle);
      node.title = label;
      node.setAttribute('aria-label', label);
    }
    for (const node of document.querySelectorAll('[data-hour-at]')) node.textContent = hourOf(node.dataset.hourAt);
    for (const node of document.querySelectorAll('[data-span-from]')) {
      node.textContent = hourOf(node.dataset.spanFrom) + '–' + hourOf(node.dataset.spanTo);
    }
    for (const node of document.querySelectorAll('.hit[data-from]')) {
      const label = hourOf(node.dataset.from) + '–' + hourOf(node.dataset.to);
      node.dataset.label = label;
      node.setAttribute('aria-label', label + ': ' + node.dataset.count + ' statement(s)');
    }
  };
  window.snowtestRelabel = relabel;
  relabel();
})();
</script>`;

// The page is rendered on the server, which runs in UTC and cannot know the
// reader's clock. This hands it over in a `tz` cookie, once: the next load is
// rendered in it, days and wash included. It reloads only after reading that zone
// back out of the cookie, so a browser that keeps none stays a UTC page.
const ZONE_SCRIPT = `<script>
(() => {
  let zone = 'UTC';
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch {}
  const saved = () => {
    const hit = /(?:^|;\\s*)tz=([^;]*)/.exec(document.cookie);
    try { return hit ? decodeURIComponent(hit[1]) : ''; } catch { return ''; }
  };
  if (saved() === zone) return;
  document.cookie = 'tz=' + encodeURIComponent(zone) + '; path=/; max-age=31536000; samesite=lax';
  if (saved() === zone) location.reload();
})();
</script>`;

// The Clear Data and Control plane tabs are static, so their listeners can hold
// their elements.
const CLEAR_SCRIPT = `<script>
(() => {
  const WORD = 'Delete All Data';
  const timingsDialog = document.getElementById('clear-timings-dialog');
  const allDialog = document.getElementById('clear-all-dialog');
  const word = document.getElementById('clear-word');
  const go = document.getElementById('clear-go');
  const error = document.getElementById('clear-error');
  const fail = (what, problem) => {
    error.hidden = false;
    error.textContent = what + ' failed: ' + problem.message;
  };

  document.getElementById('clear-timings-open').addEventListener('click', () => {
    error.hidden = true;
    timingsDialog.showModal();
  });
  document.getElementById('clear-all-open').addEventListener('click', () => {
    error.hidden = true;
    word.value = '';
    go.disabled = true;
    allDialog.showModal();
    word.focus();
  });
  // A dialog is opened by the control naming it, and a refresh swaps the
  // timings body that holds the calendar button, so the page listens from the
  // document: the button in the fresh copy opens the dialog with nothing bound
  // to it, and a handler outlives the swap that removed its element.
  // The month is a look inside the dialog, not a state the page keeps: paging to
  // a month and closing without picking a day leaves nothing behind, so the next
  // open starts from the month of the day the page shows. That markup is the one
  // this load rendered, before any arrow touched it.
  const daysAtLoad = document.getElementById('days-dialog');
  const opening = daysAtLoad?.querySelector('.daypicker')?.outerHTML ?? '';
  document.addEventListener('click', async (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const opener = target.closest('[data-open]');
    if (opener) {
      const dialog = document.getElementById(opener.dataset.open);
      if (dialog) dialog.showModal();
      return;
    }
    const closer = target.closest('.modal [data-close]');
    if (closer) {
      closer.closest('dialog')?.close();
      return;
    }
    // The month arrows are links, so they page with the script off. With it on
    // the month is fetched and swapped in place: the dialog stays open, and the
    // chart and table behind it are not reloaded under the pointer.
    const arrow = target.closest('#days-dialog .dayarrow[href]');
    if (!arrow) return;
    event.preventDefault();
    const html = await (await fetch(arrow.href)).text();
    const next = new DOMParser()
      .parseFromString(html, 'text/html')
      .querySelector('#days-dialog .daypicker');
    const current = document.querySelector('#days-dialog .daypicker');
    if (!next || !current) return;
    current.replaceWith(next);
    history.replaceState(null, '', arrow.getAttribute('href'));
    next.querySelector('.dayarrow[href]')?.focus();
  });
  // Toggle rather than close: the same thing for a dialog that opened and
  // closed, and it is the one this page is sure to receive. It does not bubble,
  // but the capture phase reaches it on the way down, so one listener hears the
  // dialog a refresh swapped in as well as the one this load rendered.
  document.addEventListener(
    'toggle',
    (event) => {
      const dialog = event.target;
      if (!(dialog instanceof HTMLDialogElement) || dialog.id !== 'days-dialog') return;
      if (dialog.open) return;
      const current = dialog.querySelector('.daypicker');
      if (opening && current && current.outerHTML !== opening) current.outerHTML = opening;
      // The bar names the day the page shows, so the month that was only looked
      // at is dropped from it along with the grid above.
      const query = new URLSearchParams(location.search);
      if (!query.has('month')) return;
      query.delete('month');
      const search = query.toString();
      history.replaceState(null, '', location.pathname + (search ? '?' + search : '') + location.hash);
    },
    true,
  );
  // A confirmation is for the click that caused it, not for every refresh after.
  // The flag lives in the URL so it survives the redirect, and is dropped as soon
  // as the page renders: the banner stays on screen, a reload no longer shows it.
  const flag = new URLSearchParams(location.search);
  if (flag.has('cleared') || flag.has('seeded')) {
    history.replaceState(null, '', location.pathname + location.hash);
  }

  // A method=dialog form closes on submit, and Enter in the text field is an
  // implicit submit: without this, Enter dismissed the dialog and did nothing.
  // Neither dialog does anything on Enter; both act only on their own button.
  for (const form of document.querySelectorAll('.modal form')) {
    form.addEventListener('submit', (event) => event.preventDefault());
  }

  const seedDialog = document.getElementById('seed-dialog');
  const seedError = document.getElementById('seed-error');
  document.getElementById('seed-open').addEventListener('click', () => {
    seedError.hidden = true;
    seedDialog.showModal();
  });
  document.getElementById('seed-yes').addEventListener('click', async (event) => {
    event.target.disabled = true;
    seedError.hidden = true;
    try {
      const response = await fetch('/_snowtest/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      location.replace('/?seeded=examples#control');
    } catch (problem) {
      event.target.disabled = false;
      seedDialog.close();
      seedError.hidden = false;
      seedError.textContent = 'Seeding failed: ' + problem.message;
    }
  });

  document.getElementById('clear-timings-yes').addEventListener('click', async (event) => {
    event.target.disabled = true;
    try {
      const response = await fetch('/_snowtest/queries/clear', { method: 'POST' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      location.replace('/?cleared=timings#clear');
    } catch (problem) {
      event.target.disabled = false;
      timingsDialog.close();
      fail('Clear', problem);
    }
  });
  word.addEventListener('input', () => {
    go.disabled = word.value !== WORD;
  });
  go.addEventListener('click', async () => {
    go.disabled = true;
    try {
      const response = await fetch('/_snowtest/reset', { method: 'POST' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      location.replace('/?cleared=reset#clear');
    } catch (problem) {
      go.disabled = false;
      allDialog.close();
      fail('Reset', problem);
    }
  });
})();
</script>`;

const pad = (n: number): string => String(n).padStart(2, '0');

/** Server-local `YYYY-MM-DD HH:MM:SS TZ`; `server time` if no zone name. */
export function formatServerTime(date: Date): string {
  const zone =
    new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
      .formatToParts(date)
      .find((part) => part.type === 'timeZoneName')?.value || 'server time';
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return `${day} ${time} ${zone}`;
}

/** Compact elapsed time, e.g. `2d 3h 04m`, `1h 02m 05s`, `12m 30s`, `5s`. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days}d ${hours}h ${pad(minutes)}m`;
  if (hours > 0) return `${hours}h ${pad(minutes)}m ${pad(seconds)}s`;
  if (minutes > 0) return `${minutes}m ${pad(seconds)}s`;
  return `${seconds}s`;
}

/** A single statement is usually under a second, so this counts in milliseconds. */
function formatElapsed(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)}s`;
}

/** One-line statement text for a table cell; the full text is the cell's title. */
function shorten(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

const HOUR_MS = 3_600_000;

/** `HH:MM`, in the same server time the timings table prints, and in the shape
 *  the browser relabels a tick or the chip to. */
function formatHour(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** `Nov 20, 2026`: the chart head and a picker cell name the day alike. */
function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, date)));
}

const CHART = { width: 720, height: 105, left: 30, right: 8, top: 8, bottom: 22 } as const;

/**
 * The hour-of-requests line above the timings table.
 *
 * Inline SVG built here, so the page carries no chart library, and no client
 * state either: the selected hour is a URL parameter and every bar is a link.
 * Hovering reads the count off the bar's data attributes; clicking follows the
 * link — see CHART_SCRIPT. The buckets arrive whole, empty hours included, so
 * the line runs across the day instead of jumping the quiet stretches.
 */
function renderVolumeChart(
  volume: HomeVolumeState,
  selected: HomeFilterState | null,
  /** Query suffix to carry through every link: the rows dropdown is a choice the
   *  reader made, and clicking an hour is not a reason to undo it. */
  keep = '',
  /** The day the chart is anchored to when a day was picked; today otherwise. */
  picked: string | null = null,
  /** The day list the calendar cell counts from, so the head reads that same
   *  number: the picked day's count, or today's while today has a row there. */
  days: HomeDayState[] = [],
  /** The reader's clock, the one the chart and its head are drawn in. */
  zone = 'UTC',
): string {
  // The chart is a day, not a window: the picked one, or today's when none is
  // picked. The head names that date, so a line starting at midnight says so.
  const keepQuery = keep.replace(/^&/, '');
  const back = `/${keepQuery ? `?${keepQuery}` : ''}#timings`;
  const dayName = picked ? formatDay(picked) : 'Today';
  // The picked day's name is the reader's, printed by the script; today needs no
  // date at all, and a name for today would be the same word in every locale.
  const dayLabel = picked ? `<span data-day="${picked}">${escapeHtml(dayName)}</span>` : dayName;
  // The head's count is the one the calendar cell shows, read from the same list:
  // two ways of summing one table cannot make them disagree. Today has no row
  // there until a statement has run, so it falls back to the chart's own sum.
  const shown = picked ?? dayIn(zone, new Date());
  const entry = days.find((day) => day.day === shown);
  const dayStatements = entry ? entry.statements : volume.total;
  // The count sits in front of the calendar and the day it shows, so the line
  // reads as that day's count and not as a note after the title; the - was the
  // separator the title needed, and the count does not sit behind it any more.
  // Today is said because the calendar names a picked date instead.
  const dayCount = `${dayStatements} statement${dayStatements === 1 ? '' : 's'}${picked ? '' : ' today'}`;
  const head = `<div class="charthead">
    <span><strong>Statements per hour</strong></span>
    <span class="muted chartlinks"><span class="daycount">${dayCount}</span><button type="button" class="calbutton" data-open="days-dialog" aria-haspopup="dialog" title="Pick a day from the calendar" aria-label="Pick a day from the calendar">${CALENDAR_ICON}</button><span class="selectedday"${picked ? ` data-day="${picked}"` : ''}>${escapeHtml(dayName)}</span>${picked ? `<a class="dayclear" href="${back}" title="Back to today" aria-label="Back to today">&times;</a>` : ''}</span>
  </div>`;

  // Nothing timed yet: a flat line at zero would look like a quiet day, not an
  // empty table, so say which one it is.
  if (volume.total === 0) {
    return `<div class="card" id="timings-chart">
${head}
<p class="muted">Nothing is timed for ${dayLabel} yet, so there is no line to draw. Run a statement and it appears.</p>
</div>`;
  }

  const { width, height, left, right, top, bottom } = CHART;
  const count = volume.buckets.length;
  const step = (width - left - right) / count;
  const peak = Math.max(1, ...volume.buckets.map((bucket) => bucket.statements));
  const x = (index: number): number => left + index * step + step / 2;
  const y = (value: number): number => top + (height - top - bottom) * (1 - value / peak);
  const points = volume.buckets.map((bucket, index) => `${x(index).toFixed(1)},${y(bucket.statements).toFixed(1)}`);
  const area = `M${x(0).toFixed(1)},${y(0).toFixed(1)} L${points.join(' L')} L${x(count - 1).toFixed(1)},${y(0).toFixed(1)} Z`;

  const grid = [0, 0.5, 1]
    .map((fraction) => {
      const at = y(peak * fraction).toFixed(1);
      return `<line class="grid" x1="${left}" x2="${width - right}" y1="${at}" y2="${at}" />
        <text class="axis" x="${left - 6}" y="${Number(at) + 3}" text-anchor="end">${Math.round(peak * fraction)}</text>`;
    })
    .join('');

  const selectedIndex = selected
    ? volume.buckets.findIndex(
        (bucket) => bucket.start.getTime() === Math.floor(selected.from.getTime() / HOUR_MS) * HOUR_MS,
      )
    : -1;

  const band =
    selectedIndex >= 0
      ? `<rect class="band" x="${(x(selectedIndex) - step / 2).toFixed(1)}" y="${top}" width="${step.toFixed(1)}" height="${height - top - bottom}" />`
      : '';

  // A dot per hour is a shape; a dot per hour across a week is a smear.
  const dots =
    count <= 48
      ? volume.buckets
          .map(
            (bucket, index) =>
              `<circle class="chartdot" cx="${x(index).toFixed(1)}" cy="${y(bucket.statements).toFixed(1)}" r="${index === selectedIndex ? 4 : 2.5}" />`,
          )
          .join('')
      : '';

  const labelEvery = Math.max(1, Math.round(count / 6));
  const ticks = volume.buckets
    .map((bucket, index) => {
      const isLast = index === count - 1;
      if (index % labelEvery !== 0 && !isLast) return '';
      const anchor = isLast && index % labelEvery !== 0 ? 'end' : 'middle';
      return `<text class="axis" data-hour-at="${bucket.start.toISOString()}" x="${x(index).toFixed(1)}" y="${height - 6}" text-anchor="${anchor}">${formatHour(bucket.start)}</text>`;
    })
    .join('');

  // The picked day rides every link, so clicking an hour inside a day narrows
  // the table without throwing the day away.
  const stay = [keep.replace(/^&/, ''), picked ? `day=${picked}` : '']
    .filter(Boolean)
    .join('&');
  const hrefFor = (extra: string): string => {
    const query = [stay, extra].filter(Boolean).join('&');
    return `/${query ? `?${query}` : ''}#timings`;
  };
  const hits = volume.buckets
    .map((bucket, index) => {
      const end = new Date(bucket.start.getTime() + HOUR_MS);
      const label = `${formatHour(bucket.start)}–${formatHour(end)}`;
      // Clicking the hour that is already selected is how the filter is dropped.
      const href =
        index === selectedIndex
          ? hrefFor('')
          : hrefFor(
              `from=${encodeURIComponent(bucket.start.toISOString())}&to=${encodeURIComponent(end.toISOString())}`,
            );
      return `<rect class="hit" x="${(x(index) - step / 2).toFixed(1)}" y="${top}" width="${step.toFixed(1)}" height="${height - top - bottom}" tabindex="0" role="link"
          data-href="${href}" data-cx="${x(index).toFixed(1)}" data-cy="${y(bucket.statements).toFixed(1)}"
          data-label="${label}" data-count="${bucket.statements}"
          data-from="${bucket.start.toISOString()}" data-to="${end.toISOString()}"
          aria-label="${label}: ${bucket.statements} statement(s)" />`;
    })
    .join('');

  return `<div class="card" id="timings-chart">
${head}
<div class="chartwrap">
<div class="tooltip" id="chart-tip" hidden></div>
<svg viewBox="0 0 ${width} ${height}" data-width="${width}" data-height="${height}" role="img"
     aria-label="Statements per hour for ${escapeHtml(dayName)}">
${grid}
${band}
<path class="chartarea" d="${area}" />
<polyline class="chartline" points="${points.join(' ')}" />
${dots}
${ticks}
${hits}
</svg>
</div>
</div>`;
}

/**
 * The day picker: one month of days, and only the days something started on
 * are links.
 *
 * Days follow the reader's clock, handed over in the `tz` cookie the page's
 * script sets, so the picker, the wash and the head cannot disagree with the
 * table about which day a statement belongs to. Every link is a plain GET, so
 * the picker works with the script switched off.
 */
function renderDayPicker(
  days: HomeDayState[],
  picked: string | null,
  month: string,
  keep = '',
  zone = 'UTC',
): string {
  if (days.length === 0) {
    return `<dialog class="modal daysdialog" id="days-dialog" aria-labelledby="days-title">
  <h3 id="days-title">Pick a day</h3>
  <p class="muted">Nothing is timed yet, so there is no day to pick.</p>
  <div class="modal-actions"><button type="button" class="refresh" data-close>Close</button></div>
</dialog>`;
  }

  const counts = new Map<string, number>();
  for (const entry of days) counts.set(entry.day, entry.statements);

  const [year, monthNumber] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const monthLabel = (key: string): string => {
    const [atYear, atMonth] = key.split('-').map(Number);
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(atYear, atMonth - 1, 1)));
  };
  const name = monthLabel(month);

  // A month with no day in it is a dead stop, so an arrow goes to the nearest
  // month that holds one: with December and September in the list and nothing
  // in between, back from December lands on September, not on an empty grid.
  const monthsHeld = [...new Set(days.map((entry) => monthIn(entry.day)))].sort();
  const previous = monthsHeld.filter((key) => key < month).pop() ?? null;
  const next = monthsHeld.find((key) => key > month) ?? null;
  // The arrow is drawn either way, one that cannot be followed dimmed: an arrow
  // that vanishes is a question, a dimmed one answers it. Its title names the
  // month it lands on, so a jump over a gap is not a surprise; `data-arrow` says
  // which way it goes, so the script can rebuild that title in its own words.
  const arrow = (
    towards: string | null,
    direction: 'previous' | 'next',
    label: string,
    glyph: string,
    why: string,
  ): string =>
    towards === null
      ? `<span class="dayarrow off" title="${why}">${glyph}</span>`
      : `<a class="dayarrow" data-arrow="${direction}" data-month-title="${towards}" href="/?month=${towards}${keep}#timings" aria-label="${label}" title="${label}">${glyph}</a>`;

  // Today is tinted in the grid, so it can be found before it is picked. The
  // picked day is the one the grid fills, which keeps the two apart.
  const today = dayIn(zone, new Date());
  const cells: string[] = [];
  for (let blank = 0; blank < first.getUTCDay(); blank++) cells.push('<td></td>');
  for (let number = 1; number <= daysInMonth; number++) {
    const key = `${month}-${pad(number)}`;
    const statements = counts.get(key);
    const mark = key === today ? ' data-today' : '';
    if (statements === undefined) {
      cells.push(`<td${mark}><span class="off" title="No statements">${number}</span></td>`);
      continue;
    }
    const current = picked === key ? ' aria-current="date"' : '';
    cells.push(
      `<td${mark}><a data-day-cell="${key}" data-count="${statements}" href="/?day=${key}${keep}#timings"${current} title="${statements} statement(s) on ${formatDay(key)}">${number}</a></td>`,
    );
  }
  while (cells.length % 7 !== 0) cells.push('<td></td>');
  const rows: string[] = [];
  for (let index = 0; index < cells.length; index += 7) {
    rows.push(`    <tr>${cells.slice(index, index + 7).join('')}</tr>`);
  }

  return `<dialog class="modal daysdialog" id="days-dialog" aria-labelledby="days-title">
  <h3 id="days-title">Pick a day</h3>
  <div class="daypicker" id="timings-days">
  <div class="daypicker-head">
    ${arrow(
      previous,
      'previous',
      previous === null
        ? 'Previous month with statements'
        : `Previous month with statements — ${monthLabel(previous)}`,
      '&lsaquo;',
      'No statements before this month',
    )}
    <strong data-month-at="${month}">${escapeHtml(name)}</strong>
    ${arrow(
      next,
      'next',
      next === null
        ? 'Next month with statements'
        : `Next month with statements — ${monthLabel(next)}`,
      '&rsaquo;',
      'No statements after this month',
    )}
  </div>
  <table class="daypicker-grid" aria-label="Pick a day that holds statements">
    <tr>${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day) => `<th scope="col">${day}</th>`).join('')}</tr>
${rows.join('\n')}
  </table>
  <p class="muted">Only a day with statements can be picked. Days follow your clock, the one the timings table prints.</p>
  </div>
  <div class="modal-actions"><button type="button" class="refresh" data-close>Close</button></div>
</dialog>`;
}

export function renderHome(
  config: SnowtestConfig,
  origin: string,
  version: string,
  state: HomeState,
): string {
  const account = escapeHtml(config.account);
  const database = escapeHtml(config.defaultDatabase);
  const schema = escapeHtml(config.defaultSchema);
  const warehouse = escapeHtml(config.defaultWarehouse);
  const endpoint = escapeHtml(origin);
  const port = config.port;
  const verified = config.jwtPublicKey !== null;
  const authLine = verified
    ? 'key-pair JWT — signatures verified against the configured public key'
    : 'permissive — any user and password is accepted';
  const usersLine =
    config.users.length > 0
      ? `, login names limited to ${escapeHtml(config.users.join(', '))}`
      : '';
  const storageLine = config.dataDir
    ? `DuckDB files under <code>${escapeHtml(config.dataDir)}</code> — data survives a restart`
    : 'in memory — a restart is a clean slate';
  // A portable install keeps its data in the folder its conf names, so the
  // container advice about SNOWTEST_DATA_DIR would be answering a question
  // nobody on this machine asked.
  const storageBullet =
    config.portable !== null
      ? `Data lives in <code>${escapeHtml(config.dataDir ?? 'the folder the conf file names')}</code>, as <code>SnowTest.conf</code> says — one folder to back up, copy or move.`
      : 'Data lives in memory unless <code>SNOWTEST_DATA_DIR</code> is set (<code>setup.py</code> and <code>compose.yaml</code> set it).';

  const objectCount = state.databases.reduce(
    (total, db) =>
      total + db.schemas.reduce((sum, schema) => sum + schema.tables + schema.views, 0),
    0,
  );
  const databaseRows =
    state.databases
      .flatMap((db) =>
        db.schemas.map(
          (schema) =>
            `    <tr><td><code>${escapeHtml(db.name)}</code></td><td><a href="/browse/${encodeURIComponent(db.name)}/${encodeURIComponent(schema.name)}"><code>${escapeHtml(schema.name)}</code></a></td><td>${schema.tables}</td><td>${schema.views}</td></tr>`,
        ),
      )
      .join('\n') || '    <tr><td colspan="4">No databases yet.</td></tr>';
  const now = Date.now();
  const sessionRows =
    state.sessions
      .map(
        (session) =>
          `    <tr><td><code>${escapeHtml(session.user)}</code></td><td><code>${escapeHtml(session.database ?? 'NULL')}.${escapeHtml(session.schema ?? 'NULL')}</code></td><td>${escapeHtml(session.role)}</td><td>${escapeHtml(formatServerTime(session.createdAt))}</td><td>${formatDuration(now - session.createdAt.getTime())}</td></tr>`,
      )
      .join('\n') || '    <tr><td colspan="5">No active sessions.</td></tr>';
  // The verdict is a hint, not a status: a statement that never went through a dbt
  // model has none, and a dash is more honest than a green tick.
  const fidelityCell = (fidelity: string | null): string =>
    fidelity === null
      ? '<span class="null">—</span>'
      : fidelity.startsWith('approximate')
        ? `<span class="pill pill-partial" title="${escapeHtml(fidelity)}">approximate</span>`
        : '<span class="pill pill-supported">verified</span>';

  const queryRows =
    state.queries
      .map(
        (query) =>
          `    <tr><td data-at="${query.startedAt.toISOString()}">${escapeHtml(formatServerTime(query.startedAt))}</td><td><code>${escapeHtml(query.user)}</code></td><td class="sql" title="${escapeHtml(query.queryText)}">${escapeHtml(shorten(query.queryText, 90))}</td><td class="num">${escapeHtml(formatElapsed(query.elapsedMs))}</td><td class="num">${query.rowsProduced}</td><td>${escapeHtml(query.status)}</td><td>${fidelityCell(query.fidelity ?? null)}</td></tr>`,
      )
      .join('\n') || '    <tr><td colspan="7">No statements recorded yet.</td></tr>';
  const surfaceRows = LANDING_SURFACES.map(
    (surface) =>
      `  <tr><th scope="row"><a href="/operations#${escapeHtml(surface.id)}">${escapeHtml(surface.label)}</a></th><td>${escapeHtml(surface.summary)} <span class="muted">(${surface.supported} of ${surface.total} supported)</span></td></tr>`,
  ).join('\n');

  const overview = `<div class="card">
  <table>
    <tr><th>Endpoint</th><td><code>${endpoint}</code></td></tr>
    <tr><th>Account</th><td><code>${account}</code></td></tr>
    <tr><th>Default context</th><td><code>${database}.${schema}</code> &middot; warehouse <code>${warehouse}</code></td></tr>
    <tr><th>Auth</th><td>${authLine}${usersLine}</td></tr>
    <tr><th>Storage</th><td>${storageLine}</td></tr>
  </table>
</div>

<h3>What it is not</h3>
<p class="warn">
  A test double, not a replacement. No TLS, no users, roles or privileges, no ODBC,
  no warehouse sizing or cost behaviour, one result partition, JSON only. Staged
  transfers use a local directory instead of cloud object storage.
</p>
<ul>
  <li>Nothing here authenticates or authorises unless you configure a public key.</li>
  <li>Never expose it publicly or point real credentials at it.</li>
  <li>${storageBullet}</li>
</ul>`;

  // `live-body` is swapped in place by the refresh button; keep the id on the server-rendered copy.
  const live = `<div class="livebar"><span class="muted" data-stamp aria-live="polite"></span><button type="button" class="refresh" data-refresh="live-body" title="Refresh live state">${REFRESH_ICON}Refresh</button></div>
<div id="live-body">
<p class="muted">
  ${state.databases.length} database(s) &middot; ${objectCount} table/view(s) &middot;
  ${state.warehouses.length} warehouse(s) &middot; ${state.roles.length} role(s) &middot;
  ${state.stages} stage(s) &middot; ${state.sessions.length} session(s).
</p>
<table>
  <tr><th>Database</th><th>Schema</th><th>Tables</th><th>Views</th></tr>
${databaseRows}
</table>
<p class="muted">Select a schema to list its tables and preview the first rows of any of them.</p>

<h3>Active sessions</h3>
<table>
  <tr><th>User</th><th>Context</th><th>Role</th><th>Started (server time)</th><th>Length</th></tr>
${sessionRows}
</table>
</div>`;

  const python = `<pre><code>import snowflake.connector

conn = snowflake.connector.connect(
    account="${account}", user="test", password="test",
    host="localhost", port=${port}, protocol="http",
    database="${database}", schema="${schema}", warehouse="${warehouse}",
)
cur = conn.cursor()
cur.execute("SELECT CURRENT_DATABASE(), CURRENT_SCHEMA()")
print(cur.fetchall())</code></pre>`;

  const dbt = `<p>Key-pair auth is the normal way a service account reaches Snowflake, so it is the
normal way to reach this too. Add these keys to any dbt-snowflake profile:</p>
<pre><code>snowtest:
  target: dev
  outputs:
    dev:
      type: snowflake
      account: ${account}
      user: DBT_SVC
      authenticator: snowflake_jwt
      private_key_path: /absolute/path/to/rsa_key.p8
      database: ${database}
      schema: ${schema}
      warehouse: ${warehouse}
      role: SYSADMIN
      threads: 4
      host: localhost${config.portable !== null ? '' : '      # "snowtest" from another container'}
      port: ${port}
      protocol: http</code></pre>
<p>Generated keys are only verified when the server was started with a public key
(<code>SNOWTEST_JWT_PUBLIC_KEY</code>); otherwise any credential is accepted.</p>`;

  const curl = `<pre><code>curl -s -X POST '${endpoint}/api/v2/statements' \\
  -H 'Authorization: Bearer test' \\
  -H 'Content-Type: application/json' \\
  -d '{"statement":"SELECT 1 AS n"}'</code></pre>`;

  const speaks = `<table>
  <thead>
    <tr><th scope="col">Surface</th><th scope="col">Notes</th></tr>
  </thead>
  <tbody>
${surfaceRows}
  </tbody>
</table>
<p>
  <a href="/operations"><strong>Supported operations</strong></a> &mdash;
  <span class="muted">every endpoint, statement and function, with what each one does and where it stops.</span>
</p>`;

  // Each confirmation belongs to the block that caused it, under its heading.
  const noticeFor = (kind: 'timings' | 'reset' | 'seed'): string =>
    state.notice && state.notice.kind === kind
      ? `\n    <p class="ok" role="status">${escapeHtml(state.notice.text)}</p>`
      : '';
  const clearPane = `<p class="lede">
  Two things can be cleared, and neither happens on its own.
</p>

<div class="action">
  <div>
    <h3>Query timings</h3>${noticeFor('timings')}
    <p class="muted">
      ${state.queryCount} statement(s) in <code>SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY</code>.
    </p>
  </div>
  <div class="action-controls">
    <button type="button" class="refresh" id="clear-timings-open" aria-haspopup="dialog">Clear timings</button>
  </div>
</div>

<div class="action">
  <div>
    <h3>Everything</h3>${noticeFor('reset')}
    <p class="muted">
      Drops every database and its files, every stage, session and statement handle,
      and the timings table, then rebuilds the configured catalog. There is no undo.
    </p>
  </div>
  <div class="action-controls">
    <button type="button" class="refresh danger" id="clear-all-open" aria-haspopup="dialog">Delete all data</button>
  </div>
</div>

<p class="muted">
  A direct <code>POST /_snowtest/reset</code> still resets without the confirmation, as it always has.
</p>
<p class="warn" id="clear-error" hidden></p>

<dialog class="modal" id="clear-timings-dialog" aria-labelledby="clear-timings-title">
  <form method="dialog">
    <h3 id="clear-timings-title">Clear the query timings?</h3>
    <p class="muted">
      Empties <code>SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY</code> — ${state.queryCount} statement(s).
      Databases, stages and sessions stay exactly as they are.
    </p>
    <div class="modal-actions">
      <button type="button" class="refresh" data-close>Cancel</button>
      <button type="button" class="refresh danger" id="clear-timings-yes">Clear timings</button>
    </div>
  </form>
</dialog>

<dialog class="modal" id="clear-all-dialog" aria-labelledby="clear-all-title">
  <form method="dialog">
    <h3 id="clear-all-title">Delete all data?</h3>
    <p class="muted">
      Every database and its files, every stage, session and statement handle, and the
      timings table. The configured catalog is rebuilt. There is no undo.
    </p>
    <label for="clear-word">Type <code>Delete All Data</code> to confirm</label>
    <input type="text" id="clear-word" autocomplete="off" spellcheck="false" autocapitalize="off">
    <div class="modal-actions">
      <button type="button" class="refresh" data-close>Cancel</button>
      <button type="button" class="refresh danger" id="clear-go" disabled>Delete all data</button>
    </div>
  </form>
</dialog>`;

  // The count is the whole table; the list underneath is only its latest page, so
  // say both numbers whenever they differ.
  const days = state.days ?? [];
  const pickedDay = state.day ?? null;
  const zone = state.zone ?? 'UTC';
  const today = state.today ?? dayIn(zone, new Date());
  const month = state.month ?? monthIn(pickedDay ?? today);
  const fidelityOnly = state.fidelityOnly ?? false;
  const filter = state.filter ?? null;
  const volume = state.volume ?? null;
  // The hour labels carry their instant, so the page can re-render them in the
  // browser's zone without a round trip.
  const hourFrom = filter
    ? `<span data-hour-at="${filter.from.toISOString()}">${escapeHtml(formatHour(filter.from))}</span>`
    : '';
  const hourTo = filter
    ? `<span data-hour-at="${filter.to.toISOString()}">${escapeHtml(formatHour(filter.to))}</span>`
    : '';
  const timingsCount = filter
    ? fidelityOnly
      ? `${filter.statements} statement(s) started between ${hourFrom} and ${hourTo}; ${state.queries.length} of them came from a dbt model, shown below.`
      : `${filter.statements} statement(s) started between ${hourFrom} and ${hourTo}, ${
          state.queries.length < filter.statements
            ? `the ${state.queries.length} most recent below`
            : 'all of them below'
        }.`
    : fidelityOnly
      ? `${state.queryCount} statement(s) came from a dbt model, the latest ${state.queries.length} below.`
      : state.queries.length < state.queryCount
        ? `${state.queryCount} statement(s) in <code>SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY</code>, the latest ${state.queries.length} below.`
        : `${state.queryCount} statement(s) in <code>SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY</code>, all of them below.`;
  const timingsRows =
    state.queries.length > 0
      ? queryRows
      : `    <tr><td colspan="7" class="empty">${filter ? 'No statements in this hour.' : fidelityOnly ? 'No statements from a dbt model yet.' : 'No statements recorded yet.'}</td></tr>`;
  // The rows dropdown and the picked day are choices the reader made, so clearing
  // the hour keeps them: only the hour is dropped.
  const keepParams = [
    fidelityOnly ? 'fidelity=model' : '',
    pickedDay ? `day=${pickedDay}` : '',
  ]
    .filter(Boolean)
    .join('&');
  const backToTimings = `/${keepParams ? `?${keepParams}` : ''}#timings`;
  // Only rendered while an hour is selected, so there is nothing to hide — and
  // nothing that can stay on screen after the filter is cleared.
  const chip = filter
    ? `<div class="chip"><span data-span-from="${filter.from.toISOString()}" data-span-to="${filter.to.toISOString()}">${escapeHtml(formatHour(filter.from))}–${escapeHtml(formatHour(filter.to))}</span> &middot; ${filter.statements} statement(s)<a href="${backToTimings}" title="Clear the hour filter" aria-label="Clear the hour filter">×</a></div>`
    : '';

  // `timings-body` is swapped in place by this tab's own refresh button.
  // Between the chart and the table, where the eye already is: which rows this
  // table shows. A real form, so it still works with the script switched off.
  const rowsFilter = `<form class="timings-filter" id="timings-fidelity-form" method="get" action="/">
  ${filter ? `  <input type="hidden" name="from" value="${filter.from.toISOString()}">` : ''}
  ${filter ? `  <input type="hidden" name="to" value="${filter.to.toISOString()}">` : ''}
  ${pickedDay ? `  <input type="hidden" name="day" value="${pickedDay}">` : ''}
  <label for="timings-fidelity">Rows</label>
  <select id="timings-fidelity" name="fidelity">
    <option value=""${fidelityOnly ? '' : ' selected'}>All statements</option>
    <option value="model"${fidelityOnly ? ' selected' : ''}>Only statements from dbt models</option>
  </select>
  <noscript><button class="refresh" type="submit">Apply</button></noscript>
</form>
<script>
(() => {
  const form = document.getElementById('timings-fidelity-form');
  const box = document.getElementById('timings-fidelity');
  if (!form || !box) return;
  box.addEventListener('change', () => {
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(form)) {
      if (typeof value === 'string' && value !== '') query.set(key, value);
    }
    const search = query.toString();
    location.assign('/' + (search ? '?' + search : '') + '#timings');
  });
})();
</script>`;

  const timings = `<div class="livebar"><span class="muted" data-stamp aria-live="polite"></span><button type="button" class="refresh" data-refresh="timings-body" title="Refresh the query timings">${REFRESH_ICON}Refresh</button></div>
<div id="timings-body">
<p class="muted">
  ${timingsCount}
  Every statement the server runs is timed into that table, newest first, the way
  Snowflake keeps it. It is a real table — query it from a client for anything
  older than this preview.
</p>
${renderDayPicker(days, pickedDay, month, fidelityOnly ? '&fidelity=model' : '', zone)}
${volume ? renderVolumeChart(volume, filter, fidelityOnly ? '&fidelity=model' : '', pickedDay, days, zone) : ''}
${fidelityOnly ? '<p class="muted">The chart and its count cover every statement; only the table below is narrowed.</p>' : ''}
${chip}
${rowsFilter}
<div class="vscroll">
<table>
  <thead>
    <tr><th scope="col">Started (your time)</th><th scope="col">User</th><th scope="col">Statement</th><th scope="col">Took</th><th scope="col">Rows</th><th scope="col">Status</th><th scope="col">Fidelity</th></tr>
  </thead>
  <tbody>
${timingsRows}
  </tbody>
</table>
</div>
</div>`;

  // Only the read-only endpoints are links: a link is a GET. Seed is a button of its
  // own because it asks first and then posts; reset and clear stay labels, since a
  // pill you can click by accident is the last thing they need.
  const endpointRow = (title: string, what: string, path?: string): string => {
    const label = `<code>${title}</code>`;
    const cell = path
      ? `<a class="endpoint" href="${path}" target="_blank" rel="noreferrer">${label}</a>`
      : label;
    return `  <tr><th>${cell}</th><td>${what}</td></tr>`;
  };

  const seedRow = `  <tr><th><button type="button" class="endpoint" id="seed-open" aria-haspopup="dialog" title="Seed the example tables (asks first)"><code>POST /_snowtest/seed</code></button></th><td>run a SQL script: <code>{"sql": "..."}</code>, or the bundled examples when the body carries none</td></tr>`;

  const control = `<table>
${endpointRow('GET /_snowtest/health', 'liveness probe', '/_snowtest/health')}
${endpointRow('GET /_snowtest/state', 'databases, schemas, warehouses, roles, stages, sessions', '/_snowtest/state')}
${seedRow}
${endpointRow('POST /_snowtest/reset', 'drop everything, persisted files included, and recreate the configured catalog')}
${endpointRow('POST /_snowtest/queries/clear', 'empty the query timings table')}
</table>
${noticeFor('seed')}
<p class="warn" id="seed-error" hidden></p>

<dialog class="modal" id="seed-dialog" aria-labelledby="seed-title">
  <form method="dialog">
    <h3 id="seed-title">Seed the example tables?</h3>
    <p class="muted">
      <code>data/examples.sql</code> replaces the five tables under
      <code>SNOWTEST.EXAMPLES</code>, so edits you made to them are lost. Nothing else is
      touched.
    </p>
    <div class="modal-actions">
      <button type="button" class="refresh" data-close>Cancel</button>
      <button type="button" class="refresh" id="seed-yes">Seed examples</button>
    </div>
  </form>
</dialog>`;

  const connect = renderTabs(
    [
      { id: 'connect-python', label: 'Python', html: python },
      { id: 'connect-dbt', label: 'dbt', html: dbt },
      { id: 'connect-curl', label: 'curl', html: curl },
    ],
    { variant: 'sub' },
  );

  const body = `<h1>A Snowflake-compatible stub server</h1>
<p class="lede">
  Snowflake, minus the cloud bill. SnowTest is a local Snowflake look-alike powered by
  DuckDB, so you can run your connectors, Snowpark and dbt projects on your laptop.
  Your data survives restarts, and your wallet survives too.
</p>

${renderTabs(
  HOME_TABS.map((tab) => ({
    ...tab,
    html: { overview, live, connect, speaks, control, timings, clear: clearPane }[tab.id],
  })),
  { hash: true },
)}
${REFRESH_SCRIPT}
${CHART_SCRIPT}
${TIMES_SCRIPT}
${ZONE_SCRIPT}
${CLEAR_SCRIPT}`;

  return renderPage({ title: 'snowtest — Snowflake-compatible stub server', body, version, nav: 'home' });
}

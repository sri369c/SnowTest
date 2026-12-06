// Copyright (c) 2026 Srinivas Chaturvedula

/**
 * The catalog browser: `/browse/<database>/<schema>` and one table's preview.
 *
 * Counts on the landing page tell you how much exists; this is how you look at
 * it. The preview is read-only, and the schema list is read-only except for one
 * thing: a row can be dropped. That cannot be undone, so the button opens a
 * dialog that has the object's name typed out before it posts. Everything is
 * rendered inline and deliberately capped — a preview of the first rows, not a
 * query console. Anything bigger belongs in a real client pointed at the same
 * server.
 */

import { HOME_TABS } from './home.js';
import { escapeHtml, renderPage, renderTabLinks } from './page.js';
import { SERVER_VERSION } from '../http/protocol.js';

/** Rows shown per preview. Small enough to stay a glance, not a table dump. */
export const PREVIEW_LIMIT = 50;

/** Longest cell value before it is truncated for display. */
const CELL_LIMIT = 120;

// Both of a row's actions are icons, so each control carries its name twice:
// `aria-label` for a screen reader and `title` for the pointer. An icon with
// nothing saying what it does is a guess.
// An eye, not a magnifier: a magnifier is a search field's icon, and this is
// a look at what an object holds.
const PREVIEW_ICON =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M1.5 8s2.4-4.1 6.5-4.1S14.5 8 14.5 8s-2.4 4.1-6.5 4.1S1.5 8 1.5 8Z"/><circle cx="8" cy="8" r="1.9"/></svg>';
const DROP_ICON =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2.75 4.5h10.5M6 4.5V3.25h4V4.5M4.1 4.5l.6 8.25h6.6l.6-8.25M6.75 7.25v3.5M9.25 7.25v3.5"/></svg>';

export interface BrowseTable {
  name: string;
  kind: string;
  rows: number | null;
}

export interface BrowseColumn {
  name: string;
  duckType: string;
}

export interface BrowsePreview {
  database: string;
  schema: string;
  table: string;
  kind: string;
  columns: BrowseColumn[];
  rows: unknown[][];
  total: number | null;
}

/** What a drop just did, carried across the redirect that follows it. */
export interface BrowseNotice {
  kind: 'dropped' | 'gone';
  /** The object's name as it was stored, not as the URL spelled it. */
  name: string;
  /** `TABLE`, `VIEW`, … — empty when the object had already gone. */
  objectKind: string;
}

const browsePath = (database: string, schema: string, table?: string): string => {
  const base = `/browse/${encodeURIComponent(database)}/${encodeURIComponent(schema)}`;
  return table === undefined ? base : `${base}/${encodeURIComponent(table)}`;
};

/** A row's drop is a POST, never a link: it removes the object it names. */
const dropPath = (database: string, schema: string, table: string): string =>
  `${browsePath(database, schema, table)}/drop`;

const columnCount = (tables: BrowseTable[], kind: string): number =>
  tables.filter((table) => table.kind === kind).length;

/** `1 row`, `0 rows`, `50 rows` — no parenthesised plurals in the prose. */
const plural = (count: number, noun: string): string =>
  `${count.toLocaleString('en-US')} ${noun}${count === 1 ? '' : 's'}`;

/**
 * Render one cell. Values arrive as JS, not strings, so each type gets a shape.
 * The declared column type matters: a `DATE` is a `Date` at midnight, and
 * printing its time would invent a precision the column does not have.
 */
export function formatValue(value: unknown, duckType = ''): string {
  if (value === null || value === undefined) return '<span class="null">NULL</span>';
  if (value instanceof Date) {
    const iso = value.toISOString();
    if (/^DATE$/i.test(duckType.trim())) return escapeHtml(iso.slice(0, 10));
    return escapeHtml(iso.endsWith('Z') ? iso.slice(0, -1).replace('T', ' ') : iso);
  }
  if (typeof value === 'bigint') return escapeHtml(value.toString());
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value instanceof Uint8Array) {
    return `<span class="null">&lt;${value.byteLength} bytes&gt;</span>`;
  }
  const text =
    typeof value === 'object' ? JSON.stringify(value) ?? '[object]' : String(value);
  if (text.length <= CELL_LIMIT) return escapeHtml(text);
  return `${escapeHtml(text.slice(0, CELL_LIMIT))}…`;
}

const LIVE = '/#live';

// Browse pages drill down from Home → Live state: show Home's tabs with Live state current.
const homeTabs = (): string =>
  renderTabLinks(HOME_TABS.map((tab) => ({ href: `/#${tab.id}`, label: tab.label })), LIVE);

const pageHead = (database: string, schema: string, table?: string): string => {
  const databaseLink = escapeHtml(database);
  const schemaLink = table ? `<a href="${browsePath(database, schema)}">${escapeHtml(schema)}</a>` : escapeHtml(schema);
  const tail = table ? ` <span class="muted">/</span> <code>${escapeHtml(table)}</code>` : '';
  return `${homeTabs()}
<p class="crumb"><a href="${LIVE}">&larr; Live state</a> <span class="muted">/</span> ${databaseLink} <span class="muted">/</span> ${schemaLink}${tail}</p>`;
};

// The dialog behind a row's Drop, and the little that makes it a confirmation.
// It never prints the object's name: the name has to be typed, so it cannot be
// copied out of the sentence in front of it, and the row is where it is read.
// The form has no action until a button is clicked, so nothing in this markup
// can post on its own, and the guard is against a misclick, not against a
// client that posts to the address directly.
const DROP_PANEL = `<dialog class="modal" id="drop-dialog" aria-labelledby="drop-title">
  <form method="post" id="drop-form">
    <h3 id="drop-title">Drop this object?</h3>
    <p class="muted">
      The one in the row you chose, with all of its rows. Nothing else in the
      schema is touched, and there is no undo.
    </p>
    <label for="drop-word">Type the object's name, in capitals, to confirm</label>
    <input type="text" id="drop-word" autocomplete="off" spellcheck="false" autocapitalize="characters">
    <div class="modal-actions">
      <button type="button" class="refresh" data-close>Cancel</button>
      <button type="submit" class="refresh danger" id="drop-go" disabled>Drop</button>
    </div>
  </form>
</dialog>
<script>
(() => {
  const dialog = document.getElementById('drop-dialog');
  const form = document.getElementById('drop-form');
  const word = document.getElementById('drop-word');
  const go = document.getElementById('drop-go');
  if (!dialog || !form || !word || !go) return;
  let target = null;
  // Heard from the document, so a row added by a later render needs nothing
  // bound to it, and one listener covers every Drop on the page.
  document.addEventListener('click', (event) => {
    const node = event.target instanceof Element ? event.target : null;
    if (!node) return;
    if (node.closest('#drop-dialog [data-close]')) {
      dialog.close();
      return;
    }
    const opener = node.closest('[data-drop]');
    if (!opener) return;
    // Every open starts from an empty field, not from the last name typed, and
    // from the row that was just clicked: a close does not reset anything,
    // because a dialog is only ever submitted while it is open.
    target = { action: opener.dataset.drop, name: opener.dataset.object, kind: opener.dataset.kind };
    form.action = target.action;
    word.value = '';
    go.disabled = true;
    go.textContent = 'Drop ' + (target.kind === 'VIEW' ? 'view' : 'table');
    dialog.showModal();
    word.focus();
  });
  // The name has to be typed in capitals, whatever the object's own spelling
  // is: a quoted mixed-case name is confirmed by its capitals, which is what
  // the label says, and the address the form posts to carries its real name.
  word.addEventListener('input', () => {
    go.disabled = !target || word.value !== target.name.toUpperCase();
  });
})();
</script>`;

/** `/browse/<database>/<schema>`: the objects in one schema. */
export function renderSchema(
  database: string,
  schema: string,
  tables: BrowseTable[],
  notice?: BrowseNotice,
): string {
  const rows =
    tables
      .map((table) => {
        const name = `<a href="${browsePath(database, schema, table.name)}"><code>${escapeHtml(table.name)}</code></a>`;
        const count = table.rows === null ? '<span class="null">—</span>' : table.rows.toLocaleString('en-US');
        const preview = `<a class="rowicon" data-preview="${browsePath(database, schema, table.name)}" href="${browsePath(database, schema, table.name)}" title="Preview ${escapeHtml(table.name)}" aria-label="Preview ${escapeHtml(table.name)}">${PREVIEW_ICON}</a>`;
        const drop = `<button type="button" class="rowicon danger" data-drop="${dropPath(database, schema, table.name)}" data-object="${escapeHtml(table.name)}" data-kind="${escapeHtml(table.kind)}" title="Drop ${escapeHtml(table.kind.toLowerCase())} ${escapeHtml(table.name)}" aria-label="Drop ${escapeHtml(table.kind.toLowerCase())} ${escapeHtml(table.name)}">${DROP_ICON}</button>`;
        // The cell stays a table cell: flexing the `td` itself drops it out of
        // the row's layout, and the icons stop sitting level with the text.
        return `      <tr><td>${name}</td><td>${escapeHtml(table.kind.toLowerCase())}</td><td>${count}</td><td><span class="rowactions">${preview}${drop}</span></td></tr>`;
      })
      .join('\n') || '      <tr><td colspan="4">This schema has no tables or views.</td></tr>';

  const noticeText = notice
    ? notice.kind === 'gone'
      ? `${notice.name} was already gone; nothing changed.`
      : `Dropped ${notice.name}${notice.objectKind ? ` (${notice.objectKind.toLowerCase()})` : ''}. Nothing else in this schema was touched.`
    : '';

  const body = `${pageHead(database, schema)}
<h1>${escapeHtml(database)}.${escapeHtml(schema)}</h1>
<p class="lede">
  ${tables.length} object(s): ${columnCount(tables, 'TABLE')} table(s), ${columnCount(tables, 'VIEW')} view(s).
  Row counts are read when you load this page; a preview shows the first ${PREVIEW_LIMIT} rows.
</p>

<table>
  <thead>
    <tr><th scope="col">Object</th><th scope="col">Kind</th><th scope="col">Rows</th><th scope="col">Actions</th></tr>
  </thead>
  <tbody>
${rows}
  </tbody>
</table>
${noticeText ? `<p class="ok" role="status">${escapeHtml(noticeText)}</p>
<script>history.replaceState(null, '', location.pathname + location.hash);</script>
` : ''}${tables.length > 0 ? DROP_PANEL : ''}`;

  return renderPage({ title: `snowtest — ${database}.${schema}`, body, version: SERVER_VERSION, nav: 'home' });
}

/** `/browse/<database>/<schema>/<table>`: columns and the first rows. */
export function renderPreview(preview: BrowsePreview): string {
  const { database, schema, table, columns, rows } = preview;
  const headers = columns
    .map(
      (column) =>
        `      <th scope="col">${escapeHtml(column.name)}<span class="note">${escapeHtml(column.duckType.toLowerCase())}</span></th>`,
    )
    .join('\n');
  const bodyRows =
    rows
      .map(
        (row) =>
          `      <tr>${row
            .map((value, index) => `<td>${formatValue(value, columns[index]?.duckType)}</td>`)
            .join('')}</tr>`,
      )
      .join('\n') || `      <tr><td colspan="${Math.max(columns.length, 1)}">No rows.</td></tr>`;

  const shown = rows.length;
  const truncated = preview.total !== null && preview.total > shown;
  const caption = truncated
    ? `Showing the first ${plural(shown, 'row')} of ${preview.total?.toLocaleString('en-US')}.`
    : `${plural(shown, 'row')} in total.`;
  // The footer has to describe the table in front of the reader, not the cap:
  // a five-row table is not "a capped preview".
  const footer =
    preview.total === null
      ? `Up to ${PREVIEW_LIMIT} rows, read-only, with no filters. Point a Snowflake client at this server for the rest.`
      : truncated
        ? `A capped preview: these are the first ${shown} of ${plural(preview.total, 'row')}. Point a Snowflake client at this server for the rest.`
        : 'The whole table, read-only. Point a Snowflake client at this server to query it yourself.';

  const body = `${pageHead(database, schema, table)}
<h1><code>${escapeHtml(table)}</code></h1>
<p class="lede">
  ${escapeHtml(preview.kind.toLowerCase())} in <a href="${browsePath(database, schema)}">${escapeHtml(database)}.${escapeHtml(schema)}</a>.
  ${escapeHtml(caption)}
</p>

<div class="scroller">
<table>
  <thead>
    <tr>
${headers}
    </tr>
  </thead>
  <tbody>
${bodyRows}
  </tbody>
</table>
</div>
<p class="muted">${footer}</p>`;

  return renderPage({ title: `snowtest — ${database}.${schema}.${table}`, body, version: SERVER_VERSION, nav: 'home' });
}

/** Shown when a database, schema or object is not there (or has been dropped). */
export function renderMissing(title: string, detail: string): string {
  const body = `${homeTabs()}
<p class="crumb"><a href="${LIVE}">&larr; Live state</a></p>
<h1>${escapeHtml(title)}</h1>
<p class="lede">${escapeHtml(detail)}</p>
<p><a href="${LIVE}">Back to live state</a></p>`;
  return renderPage({ title: `snowtest — ${title}`, body, version: SERVER_VERSION, nav: 'home' });
}

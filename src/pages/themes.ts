// Copyright (c) 2026 Srinivas Chaturvedula

/**
 * The theme control: thirteen palettes, the menu that picks one, and the inline
 * script that resolves the choice before the first paint.
 *
 * It sits beside the page shell rather than inside it because a palette is data
 * and one block of CSS: adding a theme is a line in THEMES, its token block and
 * its swatch, never a hunt through the layout.
 *
 * The preference is the reader's, not the server's. The choice is kept in
 * `sessionStorage`, so a reload holds it, a closed tab forgets it, and nothing
 * about it is sent anywhere; `system` is the default and resolves to light or
 * midnight from the device.
 *
 * Every string rendered here is a constant in this module, never request data,
 * which is why the markup is written as-is rather than escaped.
 */

interface Theme {
  /** Matches `data-theme` and the stored value. */
  id: string;
  label: string;
  /** One line under the name in the menu. */
  note: string;
  /** Heading it sits under in the menu. */
  group: string;
  /** Which glyph the toggle wears while this theme is the choice. */
  glyph: 'sun' | 'moon' | 'auto';
}

/**
 * The palettes, in menu order. `system` is the default and resolves to light or
 * midnight from the device, so a first visit still looks exactly as it did
 * before themes existed. Its swatch is drawn as a split tile, not by `note`.
 */
const THEMES: Theme[] = [
  { id: 'light', label: 'Light', note: 'Ink on paper.', group: 'Light', glyph: 'sun' },
  { id: 'dawn', label: 'Dawn', note: 'Warm rose paper.', group: 'Light', glyph: 'sun' },
  { id: 'latte', label: 'Latte', note: 'Cool, soft paper.', group: 'Light', glyph: 'sun' },
  { id: 'sky', label: 'Sky', note: 'Cool blue paper.', group: 'Light', glyph: 'sun' },
  { id: 'mint', label: 'Mint', note: 'Pale green paper.', group: 'Light', glyph: 'sun' },
  { id: 'lilac', label: 'Lilac', note: 'Pale violet paper.', group: 'Light', glyph: 'sun' },
  { id: 'midnight', label: 'Midnight', note: 'Blue-black, low glare.', group: 'Dark', glyph: 'moon' },
  { id: 'ocean', label: 'Ocean', note: 'Deep navy blue.', group: 'Dark', glyph: 'moon' },
  { id: 'forest', label: 'Forest', note: 'Deep forest green.', group: 'Dark', glyph: 'moon' },
  { id: 'plum', label: 'Plum', note: 'Deep aubergine.', group: 'Dark', glyph: 'moon' },
  { id: 'ember', label: 'Ember', note: 'Warm coal.', group: 'Dark', glyph: 'moon' },
  { id: 'graphite', label: 'Graphite', note: 'Cool grey.', group: 'Dark', glyph: 'moon' },
  { id: 'system', label: 'System', note: 'Follows this device.', group: 'Automatic', glyph: 'auto' },
];

/** The default when the browser has nothing stored. */
export const DEFAULT_THEME = 'system';

/** The theme ids, for the head script's validation. One list, two uses. */
const THEME_IDS = THEMES.map((theme) => `'${theme.id}'`).join(', ');

/** One glyph per family; the attribute rule in STYLES picks which is visible. */
const GLYPH_RULES = THEMES.map(
  (theme) => `  html[data-theme-choice="${theme.id}"] .theme-toggle .i-${theme.glyph}`,
).join(',\n');

/** The palettes, and the control that picks one. */
export const THEME_STYLES = `
  /* Palette tokens. :root is Light; every other theme redefines these and
     nothing below names a colour, so adding a palette is one block. */
  :root {
    color-scheme: light; scrollbar-gutter: stable;
    --bg: #ffffff; --fg: #1b1f24; --muted: #57606a; --border: #d0d7de;
    --surface: #f6f8fa; --link: #0969da;
    --modal-bg: #ffffff; --input-bg: #ffffff; --overlay: rgba(0, 0, 0, .35);
    --ok-fg: #1a7f37; --ok-bg: #edf5ef; --ok-border: #1a7f37;
    --danger-fg: #b42318; --danger-bg: #f9eded; --danger-hover: #fbf4f3;
    --warn: #bf8700;
    --badge-bg: #eaedf0; --badge-fg: #57606a;
    --note-bg: #f6f8fa; --note-border: #6c7278; --note-fg: #1b1f24;
    --tooltip-bg: #1b1f24; --tooltip-fg: #ffffff;
    --pill-ok-fg: #1a7f37; --pill-ok-bg: #edf5ef;
    --pill-partial-fg: #bf8700; --pill-partial-bg: #f9f3e6;
    --pill-unsupported-fg: #b42318; --pill-unsupported-bg: #f9eded;
    --chart: #0969da; --chart-focus: rgba(9, 105, 218, 0.1); --chart-band: rgba(9, 105, 218, 0.14);
    /* Today's wash in the day picker. Light pages take half the band's alpha:
       the same tint reads far stronger on white than on a dark surface. */
    --today-bg: rgba(9, 105, 218, 0.07);
  }
  html[data-theme="dawn"] {
    color-scheme: light;
    --bg: #faf4ed; --fg: #575279; --muted: #6a6683; --border: #e3d8cf;
    --surface: #f2e9e1; --link: #286983;
    --modal-bg: #faf4ed; --input-bg: #faf4ed; --overlay: rgba(0, 0, 0, .35);
    --ok-fg: #1a7f37; --ok-bg: #e8ebde; --ok-border: #1a7f37;
    --danger-fg: #b42318; --danger-bg: #f4e3dc; --danger-hover: #f7eae2;
    --warn: #bf8700;
    --badge-bg: #f0e7e0; --badge-fg: #6a6683;
    --note-bg: #f2e9e1; --note-border: #968ea0; --note-fg: #575279;
    --tooltip-bg: #575279; --tooltip-fg: #faf4ed;
    --pill-ok-fg: #1a7f37; --pill-ok-bg: #e8ebde;
    --pill-partial-fg: #bf8700; --pill-partial-bg: #f4e9d5;
    --pill-unsupported-fg: #b42318; --pill-unsupported-bg: #f4e3dc;
    --chart: #286983; --chart-focus: rgba(40, 105, 131, 0.1); --chart-band: rgba(40, 105, 131, 0.14);
    --today-bg: rgba(40, 105, 131, 0.07);
  }
  html[data-theme="latte"] {
    color-scheme: light;
    --bg: #eff1f5; --fg: #4c4f69; --muted: #5c5f77; --border: #d5d9e4;
    --surface: #e6e9ef; --link: #0e5bf4;
    --modal-bg: #eff1f5; --input-bg: #eff1f5; --overlay: rgba(0, 0, 0, .35);
    --ok-fg: #1a7f37; --ok-bg: #dee8e6; --ok-border: #1a7f37;
    --danger-fg: #b42318; --danger-bg: #eae1e3; --danger-hover: #ece7ea;
    --warn: #bf8700;
    --badge-bg: #e3e6ed; --badge-fg: #5c5f77;
    --note-bg: #e6e9ef; --note-border: #8a8da0; --note-fg: #4c4f69;
    --tooltip-bg: #4c4f69; --tooltip-fg: #eff1f5;
    --pill-ok-fg: #1a7f37; --pill-ok-bg: #dee8e6;
    --pill-partial-fg: #bf8700; --pill-partial-bg: #eae6dd;
    --pill-unsupported-fg: #b42318; --pill-unsupported-bg: #eae1e3;
    --chart: #0e5bf4; --chart-focus: rgba(14, 91, 244, 0.1); --chart-band: rgba(14, 91, 244, 0.14);
    --today-bg: rgba(14, 91, 244, 0.07);
  }
  html[data-theme="sky"] {
    color-scheme: light;
    --bg: #f4f8fd; --fg: #1d2b3a; --muted: #4d6075; --border: #d3e0f0;
    --surface: #e8f0fa; --link: #1668c9;
    --modal-bg: #f4f8fd; --input-bg: #f4f8fd; --overlay: rgba(0, 0, 0, .35);
    --ok-fg: #1a7f37; --ok-bg: #e3eeed; --ok-border: #1a7f37;
    --danger-fg: #b42318; --danger-bg: #efe7eb; --danger-hover: #f1edf2;
    --warn: #bf8700;
    --badge-bg: #e5edf7; --badge-fg: #4d6075;
    --note-bg: #e8f0fa; --note-border: #6f7c8c; --note-fg: #1d2b3a;
    --tooltip-bg: #1d2b3a; --tooltip-fg: #f4f8fd;
    --pill-ok-fg: #1a7f37; --pill-ok-bg: #e3eeed;
    --pill-partial-fg: #bf8700; --pill-partial-bg: #efede4;
    --pill-unsupported-fg: #b42318; --pill-unsupported-bg: #efe7eb;
    --chart: #1668c9; --chart-focus: rgba(22, 104, 201, 0.1); --chart-band: rgba(22, 104, 201, 0.14);
    --today-bg: rgba(22, 104, 201, 0.07);
  }
  html[data-theme="mint"] {
    color-scheme: light;
    --bg: #f5fbf7; --fg: #1c2b24; --muted: #4c6157; --border: #d5e8dd;
    --surface: #e9f5ee; --link: #127a5b;
    --modal-bg: #f5fbf7; --input-bg: #f5fbf7; --overlay: rgba(0, 0, 0, .35);
    --ok-fg: #1a7f37; --ok-bg: #e3f1e8; --ok-border: #1a7f37;
    --danger-fg: #b42318; --danger-bg: #f0eae5; --danger-hover: #f2f0ec;
    --warn: #bf8700;
    --badge-bg: #e7f2eb; --badge-fg: #4c6157;
    --note-bg: #e9f5ee; --note-border: #6f8077; --note-fg: #1c2b24;
    --tooltip-bg: #1c2b24; --tooltip-fg: #f5fbf7;
    --pill-ok-fg: #1a7f37; --pill-ok-bg: #e3f1e8;
    --pill-partial-fg: #bf8700; --pill-partial-bg: #f0efde;
    --pill-unsupported-fg: #b42318; --pill-unsupported-bg: #f0eae5;
    --chart: #127a5b; --chart-focus: rgba(18, 122, 91, 0.1); --chart-band: rgba(18, 122, 91, 0.14);
    --today-bg: rgba(18, 122, 91, 0.07);
  }
  html[data-theme="lilac"] {
    color-scheme: light;
    --bg: #fbf9ff; --fg: #2d2440; --muted: #66597e; --border: #e4dbf3;
    --surface: #f3eefc; --link: #6b3fc4;
    --modal-bg: #fbf9ff; --input-bg: #fbf9ff; --overlay: rgba(0, 0, 0, .35);
    --ok-fg: #1a7f37; --ok-bg: #e9efef; --ok-border: #1a7f37;
    --danger-fg: #b42318; --danger-bg: #f5e8ed; --danger-hover: #f7eef3;
    --warn: #bf8700;
    --badge-bg: #f1ecfa; --badge-fg: #66597e;
    --note-bg: #f3eefc; --note-border: #7f7691; --note-fg: #2d2440;
    --tooltip-bg: #2d2440; --tooltip-fg: #fbf9ff;
    --pill-ok-fg: #1a7f37; --pill-ok-bg: #e9efef;
    --pill-partial-fg: #bf8700; --pill-partial-bg: #f5eee6;
    --pill-unsupported-fg: #b42318; --pill-unsupported-bg: #f5e8ed;
    --chart: #6b3fc4; --chart-focus: rgba(107, 63, 196, 0.1); --chart-band: rgba(107, 63, 196, 0.14);
    --today-bg: rgba(107, 63, 196, 0.07);
  }
  html[data-theme="midnight"] {
    color-scheme: dark;
    --bg: #0a0f1a; --fg: #dfe6f2; --muted: #8b98ad; --border: #232c3f;
    --surface: #111827; --link: #7aa2f7;
    --modal-bg: #111827; --input-bg: #0a0f1a; --overlay: rgba(0, 0, 0, .6);
    --ok-fg: #4ade80; --ok-bg: #0f2022; --ok-border: #4ade80;
    --danger-fg: #f87171; --danger-bg: #1d1721; --danger-hover: #16141e;
    --warn: #e3b341;
    --badge-bg: #151c2b; --badge-fg: #8b98ad;
    --note-bg: #111827; --note-border: #495163; --note-fg: #dfe6f2;
    --tooltip-bg: #212837; --tooltip-fg: #dfe6f2;
    --pill-ok-fg: #4ade80; --pill-ok-bg: #0f2022;
    --pill-partial-fg: #e3b341; --pill-partial-bg: #201f1e;
    --pill-unsupported-fg: #f87171; --pill-unsupported-bg: #1d1721;
    --chart: #7aa2f7; --chart-focus: rgba(122, 162, 247, 0.14); --chart-band: rgba(122, 162, 247, 0.18);
    --today-bg: rgba(122, 162, 247, 0.16);
  }
  html[data-theme="ocean"] {
    color-scheme: dark;
    --bg: #081720; --fg: #d6e6ee; --muted: #86a3b3; --border: #1c3a4b;
    --surface: #0e2431; --link: #4cc9f0;
    --modal-bg: #0e2431; --input-bg: #081720; --overlay: rgba(0, 0, 0, .6);
    --ok-fg: #4ade80; --ok-bg: #0d2728; --ok-border: #4ade80;
    --danger-fg: #f87171; --danger-bg: #1b1e26; --danger-hover: #141c24;
    --warn: #e3b341;
    --badge-bg: #112733; --badge-fg: #86a3b3;
    --note-bg: #0e2431; --note-border: #415c6c; --note-fg: #d6e6ee;
    --tooltip-bg: #1e3440; --tooltip-fg: #d6e6ee;
    --pill-ok-fg: #4ade80; --pill-ok-bg: #0d2728;
    --pill-partial-fg: #e3b341; --pill-partial-bg: #1e2723;
    --pill-unsupported-fg: #f87171; --pill-unsupported-bg: #1b1e26;
    --chart: #4cc9f0; --chart-focus: rgba(76, 201, 240, 0.14); --chart-band: rgba(76, 201, 240, 0.18);
    --today-bg: rgba(76, 201, 240, 0.16);
  }
  html[data-theme="forest"] {
    color-scheme: dark;
    --bg: #0b1510; --fg: #dce9e0; --muted: #88a294; --border: #20372c;
    --surface: #11211a; --link: #6fcf97;
    --modal-bg: #11211a; --input-bg: #0b1510; --overlay: rgba(0, 0, 0, .6);
    --ok-fg: #4ade80; --ok-bg: #102519; --ok-border: #4ade80;
    --danger-fg: #f87171; --danger-bg: #1e1c18; --danger-hover: #171a15;
    --warn: #e3b341;
    --badge-bg: #14241d; --badge-fg: #88a294;
    --note-bg: #11211a; --note-border: #465b50; --note-fg: #dce9e0;
    --tooltip-bg: #21312a; --tooltip-fg: #dce9e0;
    --pill-ok-fg: #4ade80; --pill-ok-bg: #102519;
    --pill-partial-fg: #e3b341; --pill-partial-bg: #212515;
    --pill-unsupported-fg: #f87171; --pill-unsupported-bg: #1e1c18;
    --chart: #6fcf97; --chart-focus: rgba(111, 207, 151, 0.14); --chart-band: rgba(111, 207, 151, 0.18);
    --today-bg: rgba(111, 207, 151, 0.16);
  }
  html[data-theme="plum"] {
    color-scheme: dark;
    --bg: #130c18; --fg: #e8dcef; --muted: #a08cb0; --border: #33203f;
    --surface: #1d1225; --link: #c792ea;
    --modal-bg: #1d1225; --input-bg: #130c18; --overlay: rgba(0, 0, 0, .6);
    --ok-fg: #4ade80; --ok-bg: #171d20; --ok-border: #4ade80;
    --danger-fg: #f87171; --danger-bg: #25141f; --danger-hover: #1e111c;
    --warn: #e3b341;
    --badge-bg: #21152a; --badge-fg: #a08cb0;
    --note-bg: #1d1225; --note-border: #574662; --note-fg: #e8dcef;
    --tooltip-bg: #2d2235; --tooltip-fg: #e8dcef;
    --pill-ok-fg: #4ade80; --pill-ok-bg: #171d20;
    --pill-partial-fg: #e3b341; --pill-partial-bg: #281d1c;
    --pill-unsupported-fg: #f87171; --pill-unsupported-bg: #25141f;
    --chart: #c792ea; --chart-focus: rgba(199, 146, 234, 0.14); --chart-band: rgba(199, 146, 234, 0.18);
    --today-bg: rgba(199, 146, 234, 0.16);
  }
  html[data-theme="ember"] {
    color-scheme: dark;
    --bg: #16120f; --fg: #f0e4d8; --muted: #ab9581; --border: #382c22;
    --surface: #201a15; --link: #f0a35e;
    --modal-bg: #201a15; --input-bg: #16120f; --overlay: rgba(0, 0, 0, .6);
    --ok-fg: #4ade80; --ok-bg: #1a2218; --ok-border: #4ade80;
    --danger-fg: #f87171; --danger-bg: #281a17; --danger-hover: #211714;
    --warn: #e3b341;
    --badge-bg: #251e18; --badge-fg: #ab9581;
    --note-bg: #201a15; --note-border: #5d5146; --note-fg: #f0e4d8;
    --tooltip-bg: #312a25; --tooltip-fg: #f0e4d8;
    --pill-ok-fg: #4ade80; --pill-ok-bg: #1a2218;
    --pill-partial-fg: #e3b341; --pill-partial-bg: #2b2214;
    --pill-unsupported-fg: #f87171; --pill-unsupported-bg: #281a17;
    --chart: #f0a35e; --chart-focus: rgba(240, 163, 94, 0.14); --chart-band: rgba(240, 163, 94, 0.18);
    --today-bg: rgba(240, 163, 94, 0.16);
  }
  html[data-theme="graphite"] {
    color-scheme: dark;
    --bg: #121415; --fg: #e2e6e8; --muted: #939fa5; --border: #2c3134;
    --surface: #1a1d1f; --link: #5cc8c0;
    --modal-bg: #1a1d1f; --input-bg: #121415; --overlay: rgba(0, 0, 0, .6);
    --ok-fg: #4ade80; --ok-bg: #16241e; --ok-border: #4ade80;
    --danger-fg: #f87171; --danger-bg: #241b1c; --danger-hover: #1e191a;
    --warn: #e3b341;
    --badge-bg: #1e2123; --badge-fg: #939fa5;
    --note-bg: #1a1d1f; --note-border: #505558; --note-fg: #e2e6e8;
    --tooltip-bg: #2a2d2f; --tooltip-fg: #e2e6e8;
    --pill-ok-fg: #4ade80; --pill-ok-bg: #16241e;
    --pill-partial-fg: #e3b341; --pill-partial-bg: #272419;
    --pill-unsupported-fg: #f87171; --pill-unsupported-bg: #241b1c;
    --chart: #5cc8c0; --chart-focus: rgba(92, 200, 192, 0.14); --chart-band: rgba(92, 200, 192, 0.18);
    --today-bg: rgba(92, 200, 192, 0.16);
  }
  /* With no script no attribute is ever set, and the default is System: a dark
     device still gets a dark page. CSS cannot share a block between an attribute
     selector and a media query, so these are the midnight tokens again; keep the
     two in step. */
  @media (prefers-color-scheme: dark) {
    html:not([data-theme]) {
      color-scheme: dark;
      --bg: #0a0f1a; --fg: #dfe6f2; --muted: #8b98ad; --border: #232c3f;
      --surface: #111827; --link: #7aa2f7;
      --modal-bg: #111827; --input-bg: #0a0f1a; --overlay: rgba(0, 0, 0, .6);
      --ok-fg: #4ade80; --ok-bg: #0f2022; --ok-border: #4ade80;
      --danger-fg: #f87171; --danger-bg: #1d1721; --danger-hover: #16141e;
      --warn: #e3b341;
      --badge-bg: #151c2b; --badge-fg: #8b98ad;
      --note-bg: #111827; --note-border: #495163; --note-fg: #dfe6f2;
      --tooltip-bg: #212837; --tooltip-fg: #dfe6f2;
      --pill-ok-fg: #4ade80; --pill-ok-bg: #0f2022;
      --pill-partial-fg: #e3b341; --pill-partial-bg: #201f1e;
      --pill-unsupported-fg: #f87171; --pill-unsupported-bg: #1d1721;
      --chart: #7aa2f7; --chart-focus: rgba(122, 162, 247, 0.14); --chart-band: rgba(122, 162, 247, 0.18);
      --today-bg: rgba(122, 162, 247, 0.16);
    }
  }
  /* The theme control: one button, a menu of palettes painted in their own colours. */
  .theme { position: relative; display: inline-flex; letter-spacing: 0; text-transform: none; }
  .theme-toggle { display: inline-flex; align-items: center; justify-content: center;
                  width: 1.75rem; height: 1.75rem; padding: 0; margin: -.35rem -.35rem -.35rem 0;
                  color: var(--muted); background: none; border: 1px solid transparent;
                  border-radius: 7px; cursor: pointer; }
  .theme-toggle:hover { color: var(--link); background: var(--surface); border-color: var(--border); }
  .theme-toggle[aria-expanded="true"] { color: var(--link); background: var(--surface);
                                        border-color: var(--border); }
  .theme-toggle svg { display: none; width: 16px; height: 16px; }
  /* One glyph per family, so the icon still says "light" or "dark" while the
     accent follows the page. The list is generated from THEMES. */
${GLYPH_RULES},
  html:not([data-theme-choice]) .theme-toggle .i-auto { display: block; }

  .theme-menu { position: absolute; top: calc(100% + .4rem); right: 0; z-index: 20;
                width: min(26rem, calc(100vw - 1.5rem)); padding: .3rem; margin: 0;
                max-height: min(70vh, 34rem); overflow-y: auto; overscroll-behavior: contain;
                background: var(--modal-bg); border: 1px solid var(--border); border-radius: 10px;
                box-shadow: 0 12px 32px var(--overlay);
                animation: pop .12s ease-out; }
  .theme-menu[hidden] { display: none; }
  /* Light and dark side by side; anything that is neither runs full width below. */
  .theme-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 0 .35rem;
                align-items: start; }
  @keyframes pop { from { opacity: 0; transform: translateY(-4px); } }
  .theme-menu .group { margin: .5rem .45rem .1rem; font-size: .66rem; letter-spacing: .07em;
                       text-transform: uppercase; color: var(--muted); }
  .theme-menu .group:first-child { margin-top: .1rem; }
  .theme-item { display: flex; align-items: center; gap: .6rem; width: 100%; min-height: 2.6rem;
                font: inherit; font-size: .86rem; text-align: left; color: var(--fg);
                background: none; border: 0; border-radius: 7px; padding: .24rem .4rem;
                cursor: pointer; }
  .theme-item:hover, .theme-item:focus-visible { background: var(--surface); }
  .theme-item .name { flex: 1 1 auto; }
  .theme-item[aria-checked="true"] .name { font-weight: 600; }
  .theme-item .sub { display: block; font-size: .7rem; color: var(--muted); font-weight: 400;
                     line-height: 1.2; margin-top: .05rem; }
  .theme-item .tick { width: 14px; height: 14px; color: var(--link); opacity: 0; flex: 0 0 auto; }
  .theme-item[aria-checked="true"] .tick { opacity: 1; }
  /* A tick belongs to the row it marks, so each column keeps it on its own outer
     edge: leading in the light column, trailing in the dark one. Trailing in both
     left the light column's tick floating in the gutter, where it read as the
     dark column's. */
  .theme-col:first-child .theme-item .tick { order: -1; }
  .theme-toggle:focus-visible, .theme-item:focus-visible { outline: 2px solid var(--link);
                                                           outline-offset: 1px; }

  /* A row's little page: that theme's paper, border and accent, whatever is on. */
  .swatch { flex: 0 0 auto; width: 32px; height: 24px; border-radius: 5px;
            border: 1px solid; display: flex; flex-direction: column; justify-content: center;
            gap: 3px; padding: 0 5px; }
  .swatch i { display: block; height: 2px; border-radius: 2px; }
  .sw-light { background: #fff; border-color: #d0d7de; }
  .sw-light .a { background: #0969da; width: 100%; }
  .sw-light .b { background: #1b1f24; width: 65%; opacity: .45; }
  .sw-dawn { background: #faf4ed; border-color: #e3d8cf; }
  .sw-dawn .a { background: #286983; width: 100%; }
  .sw-dawn .b { background: #575279; width: 65%; opacity: .45; }
  .sw-latte { background: #eff1f5; border-color: #d5d9e4; }
  .sw-latte .a { background: #0e5bf4; width: 100%; }
  .sw-latte .b { background: #4c4f69; width: 65%; opacity: .45; }
  .sw-sky { background: #f4f8fd; border-color: #d3e0f0; }
  .sw-sky .a { background: #1668c9; width: 100%; }
  .sw-sky .b { background: #1d2b3a; width: 65%; opacity: .45; }
  .sw-mint { background: #f5fbf7; border-color: #d5e8dd; }
  .sw-mint .a { background: #127a5b; width: 100%; }
  .sw-mint .b { background: #1c2b24; width: 65%; opacity: .45; }
  .sw-lilac { background: #fbf9ff; border-color: #e4dbf3; }
  .sw-lilac .a { background: #6b3fc4; width: 100%; }
  .sw-lilac .b { background: #2d2440; width: 65%; opacity: .45; }
  .sw-midnight { background: #0a0f1a; border-color: #232c3f; }
  .sw-midnight .a { background: #7aa2f7; width: 100%; }
  .sw-midnight .b { background: #dfe6f2; width: 65%; opacity: .45; }
  .sw-ocean { background: #081720; border-color: #1c3a4b; }
  .sw-ocean .a { background: #4cc9f0; width: 100%; }
  .sw-ocean .b { background: #d6e6ee; width: 65%; opacity: .45; }
  .sw-forest { background: #0b1510; border-color: #20372c; }
  .sw-forest .a { background: #6fcf97; width: 100%; }
  .sw-forest .b { background: #dce9e0; width: 65%; opacity: .45; }
  .sw-plum { background: #130c18; border-color: #33203f; }
  .sw-plum .a { background: #c792ea; width: 100%; }
  .sw-plum .b { background: #e8dcef; width: 65%; opacity: .45; }
  .sw-ember { background: #16120f; border-color: #382c22; }
  .sw-ember .a { background: #f0a35e; width: 100%; }
  .sw-ember .b { background: #f0e4d8; width: 65%; opacity: .45; }
  .sw-graphite { background: #121415; border-color: #2c3134; }
  .sw-graphite .a { background: #5cc8c0; width: 100%; }
  .sw-graphite .b { background: #e2e6e8; width: 65%; opacity: .45; }

  .sw-system { border-color: #d0d7de; overflow: hidden; padding: 0;
               background: linear-gradient(100deg, #fff 0 50%, #0a0f1a 50% 100%); }
  .sw-system::before { content: ""; display: block; height: 2px; border-radius: 2px;
                       margin: 5px 0 0 5px; width: 55%;
                       background: linear-gradient(100deg, #0969da 0 50%, #7aa2f7 50% 100%); }
  .theme-sep { height: 1px; background: var(--border); margin: .35rem .4rem; }
  /* Two columns need the width; below this the menu is one list again. */
  @media (max-width: 34rem) {
    .theme-menu { width: min(20rem, calc(100vw - 1.5rem)); }
    .theme-cols { grid-template-columns: 1fr; gap: 0; }
    /* One list again, so one place for the tick: trailing, as in a menuitemradio. */
    .theme-col:first-child .theme-item .tick { order: 0; }
  }
  @media (prefers-reduced-motion: reduce) { .theme-menu { animation: none; } }

`;

/** One row: swatch, name, note, and the tick the script moves. */
function themeItem(theme: Theme): string {
  const swatch =
    theme.id === 'system'
      ? '<span class="swatch sw-system" aria-hidden="true"></span>'
      : `<span class="swatch sw-${theme.id}" aria-hidden="true"><i class="a"></i><i class="b"></i></span>`;
  return `
      <button type="button" role="menuitemradio" class="theme-item" data-choice="${theme.id}" aria-checked="${theme.id === DEFAULT_THEME ? 'true' : 'false'}">
        ${swatch}
        <span class="name">${theme.label}<span class="sub">${theme.note}</span></span>
        <svg class="tick" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 8.5l3.5 3.5 7.5-8"/></svg>
      </button>`;
}

/** The two groups that pair as columns; every other group runs full width. */
const COLUMN_GROUPS = ['Light', 'Dark'];

/**
 * The theme control's menu, in one place with its data.
 *
 * System is the default and most readers want it, so it leads: full width under its
 * own heading, then a hairline, then Light and dark side by side. Anything that is
 * neither light nor dark can never be filed under a column it does not belong to.
 *
 * It renders server-side rather than being built by the script: the menu is
 * content, the script only decides which row is checked and what the page wears.
 */
function themeMenu(): string {
  const rows = (group: string) =>
    THEMES.filter((theme) => theme.group === group).map(themeItem).join('');
  let markup = '';
  let group = '';
  for (const theme of THEMES.filter((entry) => !COLUMN_GROUPS.includes(entry.group))) {
    if (theme.group !== group) {
      group = theme.group;
      markup += `
      <p class="group" role="presentation">${group}</p>`;
    }
    markup += themeItem(theme);
  }
  markup += `
      <div class="theme-sep" role="presentation"></div>
      <div class="theme-cols">
        <div class="theme-col">
          <p class="group" role="presentation">Light</p>${rows('Light')}
        </div>
        <div class="theme-col">
          <p class="group" role="presentation">Dark</p>${rows('Dark')}
        </div>
      </div>`;
  return markup;
}

/** The control the shell embeds: the toggle button and the menu it opens. */
export function renderThemeControl(): string {
  return `<div class="theme">
<button type="button" class="theme-toggle" aria-haspopup="menu" aria-expanded="false" aria-label="Theme">${THEME_GLYPHS}</button>
<div class="theme-menu" id="theme-menu" role="menu" aria-label="Theme" hidden>${themeMenu()}
</div>
</div>`;
}

/**
 * Resolves the stored choice before the body is parsed, so a page never paints
 * in the wrong palette and then corrects itself. Kept inline and tiny: the
 * reader's browser gets it with the page, and it is the only script that must
 * run first.
 */
export const THEME_SCRIPT = `<script>
(() => {
  const KEY = 'snowtest-theme';
  const CHOICES = [${THEME_IDS}];
  const root = document.documentElement;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const read = () => {
    try {
      const saved = sessionStorage.getItem(KEY);
      if (CHOICES.includes(saved)) return saved;
    } catch (error) {}
    return '${DEFAULT_THEME}';
  };
  const apply = (choice) => {
    root.dataset.theme = choice === 'system' ? (dark.matches ? 'midnight' : 'light') : choice;
    root.dataset.themeChoice = choice;
    const toggle = document.querySelector('.theme-toggle');
    if (!toggle) return;
    const label = 'Theme: ' + choice + (choice === 'system' ? ' (follows this device)' : '') +
      ' — change theme';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    for (const item of document.querySelectorAll('.theme-item[data-choice]')) {
      item.setAttribute('aria-checked', String(item.dataset.choice === choice));
    }
  };
  const choose = (choice) => {
    apply(choice);
    try { sessionStorage.setItem(KEY, choice); } catch (error) {}
  };
  const menu = () => document.getElementById('theme-menu');
  const toggle = () => document.querySelector('.theme-toggle');
  const close = (refocus) => {
    const list = menu();
    if (!list || list.hidden) return;
    list.hidden = true;
    const button = toggle();
    if (button) {
      button.setAttribute('aria-expanded', 'false');
      if (refocus) button.focus();
    }
  };
  const open = () => {
    const list = menu();
    if (!list) return;
    list.hidden = false;
    const button = toggle();
    if (button) button.setAttribute('aria-expanded', 'true');
    const items = [...list.querySelectorAll('.theme-item')];
    const checked = items.find((item) => item.getAttribute('aria-checked') === 'true') || items[0];
    if (checked) checked.focus();
  };
  apply(read());
  addEventListener('DOMContentLoaded', () => apply(read()));
  dark.addEventListener('change', () => { if (read() === 'system') apply('system'); });
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest('.theme-toggle')) {
      const list = menu();
      if (list && list.hidden) open(); else close(false);
      return;
    }
    const item = target.closest('.theme-item[data-choice]');
    if (item) { choose(item.dataset.choice); close(true); return; }
    if (!target.closest('.theme')) close(false);
  });
  document.addEventListener('keydown', (event) => {
    const list = menu();
    if (!list || list.hidden) {
      if (event.key === 'ArrowDown' && document.activeElement === toggle()) {
        event.preventDefault();
        open();
      }
      return;
    }
    const items = [...list.querySelectorAll('.theme-item')];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); close(true); return; }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && index >= 0) {
      event.preventDefault();
      items[(index + step + items.length) % items.length].focus();
    }
    // Left and right move between the columns, not through the list: a group the
    // reader can see deserves a key. Spatial and unexciting on purpose -- left goes
    // left, right goes right, and the edges stay put rather than wrapping, so a key
    // never sends the eye to the far side of the menu. System is in neither column,
    // so it ignores both.
    const across = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (across && index >= 0) {
      const column = document.activeElement && document.activeElement.closest('.theme-col');
      if (column) {
        const columns = [...list.querySelectorAll('.theme-col')];
        const target = columns[columns.indexOf(column) + across];
        if (target) {
          event.preventDefault();
          const inColumn = [...column.querySelectorAll('.theme-item')];
          const inTarget = [...target.querySelectorAll('.theme-item')];
          const row = inColumn.indexOf(document.activeElement);
          inTarget[Math.min(row, inTarget.length - 1)].focus();
        }
      }
    }
    if (event.key === 'Tab') close(false);
  });
})();
</script>`;


/** The three family glyphs; GLYPH_RULES shows the one that matches the choice. */
const THEME_GLYPHS = `<svg class="i-sun" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
        <circle cx="8" cy="8" r="2.9"/>
        <path d="M8 1.2v1.6M8 13.2v1.6M1.2 8h1.6M13.2 8h1.6M3.2 3.2l1.15 1.15M11.65 11.65l1.15 1.15M12.8 3.2l-1.15 1.15M4.35 11.65L3.2 12.8"/>
      </svg><svg class="i-moon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M13.4 9.6A5.9 5.9 0 0 1 6.4 2.6a5.9 5.9 0 1 0 7 7z"/>
      </svg><svg class="i-auto" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <circle cx="8" cy="8" r="5.4"/>
        <path d="M8 2.6a5.4 5.4 0 0 1 0 10.8z" fill="currentColor" stroke="none"/>
      </svg>`;

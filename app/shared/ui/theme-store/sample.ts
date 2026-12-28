// The one library every theme's pictures are drawn over (scripts/theme-pictures.ts; a theme from somebody else, drawn
// in the store: ./drawing.ts): invented sites at .example addresses, icons drawn here. Nothing of anyone's own, and no
// company's name or mark. A fixed sample, so a picture changes only when its theme (or this file) does.
import type { Host } from '../host.ts';

export type SampleState = NonNullable<ReturnType<Host['getState']>>;
type SampleTab = { id: number, windowId: number, index: number, title: string, url: string, favIconUrl: string, active: boolean, lastActive: number, audible?: boolean };

const WINDOW = 1;
const svg = (body: string, bg: string) => `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${bg}"/>${body}</svg>`)}`;
const line = (d: string, color = '#fff', width = 2.6) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

// [host, its icon]
const ICONS: Record<string, string> = {
  'lantern.example': svg(`<circle cx="16" cy="16" r="8.4" fill="none" stroke="#fff" stroke-width="2.6"/><circle cx="16" cy="16" r="3.2" fill="#fff"/>`, '#c2412d'),
  'breadnotes.example': svg(`<path d="M7 19c0-6 4-9 9-9s9 3 9 9v3H7z" fill="#fff"/>${line('M13 14l-1.6 4M18.4 14l-1.6 4', '#a86a1e', 2)}`, '#a86a1e'),
  'wayfarer.example': svg(`<path d="M16 6.5l7 19-7-4.6-7 4.6z" fill="#fff"/>`, '#0f7a6c'),
  'skylark.example': svg(line('M6.5 18.5c4 0 5-6 9.5-6s5.5 6 9.5 6M9 23.5h14'), '#1f63d6'),
  'nimbus.example': svg(`<path d="M10.5 22.5a4.5 4.5 0 01.2-9 6 6 0 0111.5 1.4 3.9 3.9 0 01-.7 7.6z" fill="#fff"/>`, '#4b86c9'),
  'taskly.example': svg(line('M8 16.5l5 5L24 11', '#fff', 3.2), '#6b4de0'),
  'gauge.example': svg(line('M8 23v-6M16 23V9M24 23v-9.5', '#fff', 3.4), '#d9560f'),
  'forge.example': svg(`${line('M11 10v12M11 18c0-4 10-1 10-7', '#fff', 2.4)}<circle cx="11" cy="9" r="2.6" fill="#fff"/><circle cx="11" cy="23" r="2.6" fill="#fff"/><circle cx="21" cy="10" r="2.6" fill="#fff"/>`, '#262b33'),
  'northtype.example': svg(line('M9 24L16 8l7 16M11.6 18.5h8.8', '#fff', 2.8), '#111318'),
  'tidal-radio.example': svg(line('M7 16h2.5M12 11v10M16.5 7.5v17M21 11.5v9M25 15v2', '#fff', 2.8), '#8a3fd1'),
  'mail.example': svg(`<rect x="6.5" y="9" width="19" height="14" rx="2.5" fill="#fff"/>${line('M8 11.5l8 6 8-6', '#2f74e0', 2.2)}`, '#2f74e0'),
  'calendar.example': svg(`<rect x="7" y="8" width="18" height="17" rx="3" fill="#fff"/><rect x="7" y="8" width="18" height="5" rx="2" fill="#7a1f16"/><circle cx="16" cy="19" r="2.6" fill="#d23f31"/>`, '#d23f31'),
  'notes.example': svg(line('M10 11h12M10 16h12M10 21h7', '#5b4300', 2.4), '#f5c63c'),
  'photos.example': svg(`<circle cx="12" cy="12.5" r="2.6" fill="#fff"/><path d="M6.5 23.5l6-7 4 4.5 3.5-3.5 5.5 6z" fill="#fff"/>`, '#1b9a59'),
};

const HOME: [title: string, url: string][] = [
  ['The quiet return of the film camera', 'https://lantern.example/culture/film-camera'],
  ['Hydration chart: stiff dough to open crumb', 'https://breadnotes.example/hydration'],
  ['Lisbon in three days', 'https://wayfarer.example/trips/lisbon'],
  ['Late-night focus set, two hours', 'https://tidal-radio.example/sets/late-night'],
  ['Ten-day forecast', 'https://nimbus.example/ten-day'],
];
const PINS: [id: string, title: string, url: string, folder?: string][] = [
  ['p1', 'This week', 'https://taskly.example/week'],
  ['p2', 'Flights to Lisbon', 'https://skylark.example/lis', 'trip'],
  ['p3', 'Where to stay', 'https://wayfarer.example/stay', 'trip'],
  ['p4', 'Typeface shortlist', 'https://northtype.example/shortlist'],
];

// The colour of the space each theme is drawn in. Most themes take theirs from the space (the person's own choice), so
// the pictures show different ones; Blocks, Dots, Aqua, Luna and Gray keep colours of their own whatever it is.
const SPACE_COLOR: Record<string, string> = {
  arcadia: '#7c86e8', neubrutalism: '#ffd23f', pixel: '#3f9d6b', 'liquid-glass': '#4aa3df', material: '#5b8c4a', crowd: '#d8744a',
  fluent: '#2f7fc1', adwaita: '#3584e4', carbon: '#0f62fe', shadcn: '#52525b', 'one-ui': '#3e7bfa', metro: '#c2185b', aero: '#5fb0d6',
};

/** The sample as Margin stores it, for one theme. */
export function sampleState(theme: string, settings: Record<string, unknown> = {}, { small = false, page }: { small?: boolean, page?: string } = {}): SampleState {
  // (`small`: what fits a small window without scrolling, nothing playing. `page`: one of Margin's own in front.)
  const color = SPACE_COLOR[theme] ?? '#7c86e8';
  const pins = small ? PINS.slice(0, 2) : PINS;
  const tabs: Record<number, SampleTab> = {};
  const tabSpace: Record<number, string> = {};
  let id = 100;
  const open = (space: string, title: string, url: string, extra: Partial<SampleTab> = {}) => {
    const t: SampleTab = { id, windowId: WINDOW, index: 200 - id, title, url, favIconUrl: '', active: false, lastActive: 200 - id, ...extra };
    tabs[id] = t;
    tabSpace[id++] = space;
    return t;
  };
  (small ? HOME.slice(0, 3) : HOME).forEach(([title, url], i) => open('home', title, url, i === 0 ? { active: true } : i === 3 ? { audible: true } : {}));
  if (page) Object.assign(tabs[100], { title: page, url: `margin://${page.toLowerCase()}` });
  open('studio', 'Overview', 'https://gauge.example/overview');
  open('studio', 'Spacing in folders', 'https://forge.example/spacing');
  open('trip', 'Tram map', 'https://wayfarer.example/tram');
  const favorite = (fid: string, title: string, host: string, pos: number) => ({ id: fid, url: `https://${host}/`, title, pos });
  return {
    spaces: [
      { id: 'home', name: 'Home', emoji: '◆', color, theme },
      { id: 'studio', name: 'Studio', emoji: '●', color: '#e0865a', theme },
      { id: 'trip', name: 'Lisbon', emoji: '▲', color: '#3fa58a', theme },
    ],
    activeSpaceByWindow: { [WINDOW]: 'home' },
    tabSpace, tabs,
    favorites: [favorite('fa', 'Mail', 'mail.example', 0), favorite('fb', 'Calendar', 'calendar.example', 1), favorite('fc', 'Notes', 'notes.example', 2), favorite('fd', 'Photos', 'photos.example', 3)],
    pins: pins.map(([pid, title, url, folderId], pos) => ({ id: pid, spaceId: 'home', url, title, pos, ...(folderId ? { folderId } : {}) })),
    folders: [{ id: 'trip', spaceId: 'home', name: 'Trip', open: true, pos: 1 }],
    archive: [],
    settings: { sidebarPinnedOpen: true, theme, themes: {}, ...settings },
    favicons: Object.fromEntries(Object.entries(ICONS).map(([host, data]) => [`https://${host}`, { data, href: `https://${host}/icon.svg`, at: 1 }])),
    openTabsBy: { origin: 'safari-web-extension://margin', since: 1, synced: true },
    splitLimits: { paneLeast: { width: 220, height: 220 }, maxPanes: 16 },
  } as unknown as SampleState;
}

// ---- the pages in the page area: invented, drawn with plain HTML ----

const LENS = `<svg viewBox="0 0 640 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="640" height="300" fill="var(--a)"/><rect y="200" width="640" height="100" fill="var(--b)"/><rect x="178" y="80" width="284" height="162" rx="20" fill="var(--c)"/><rect x="212" y="60" width="80" height="32" rx="8" fill="var(--c)"/><rect x="178" y="108" width="284" height="12" fill="var(--b)"/><circle cx="320" cy="166" r="62" fill="var(--a)"/><circle cx="320" cy="166" r="51" fill="var(--c)"/><circle cx="320" cy="166" r="34" fill="var(--b)"/><circle cx="320" cy="166" r="18" fill="var(--c)"/><circle cx="309" cy="154" r="7" fill="var(--a)"/></svg>`;

export const PAGES: Record<string, string> = {
  article: `<article class="s-article"><nav><b>The Lantern</b><span>Culture</span><span>Making</span><span>Places</span><i>Issue 41</i></nav><h1>The quiet return of the film camera</h1><p class="by">By the Lantern desk · 6 minutes</p><figure>${LENS}</figure><p>Repair shops that had one bench now have three, and the waiting list is written in pencil. People bring cameras older than they are and ask for the same thing: make it click again.</p><p>What they get back is slower than a phone in every way that can be measured, which is rather the point.</p></article>`,
  chart: `<article class="s-chart"><h1>Hydration chart</h1><p class="by">Stiff dough to open crumb</p><ul>${[['Bagel', 55], ['Sandwich', 62], ['Baguette', 68], ['Country', 75], ['Ciabatta', 82]].map(([n, v]) => `<li><span>${n}</span><i style="width:${(v as number) - 20}%"></i><b>${v}%</b></li>`).join('')}</ul><p>Weigh the water against the flour. More of it gives bigger holes, and dough that needs a gentler hand.</p></article>`,
};

export const PAGE_CSS = `
.sample-page{--a:#eceef1;--b:#d3d7dd;--c:#8d94a0;position:absolute;inset:0;overflow:hidden;border-radius:inherit;background:#fff;color:#1d2026;font:15px/1.6 -apple-system,system-ui,sans-serif;text-align:left;letter-spacing:0;text-transform:none;text-shadow:none}
.sample-page article{max-width:640px;margin:0 auto;padding:26px 28px}
.sample-page nav{display:flex;gap:18px;font-size:13px;color:#6a6f7a;border-bottom:1px solid #e6e7ea;padding-bottom:12px;margin-bottom:26px}
.sample-page nav b{color:#1d2026;font:700 15px/1.4 ui-serif,Georgia,serif}.sample-page nav i{margin-left:auto;font-style:normal}
.sample-page h1{font:600 34px/1.14 ui-serif,Georgia,serif;margin:0 0 8px;letter-spacing:-.01em;color:inherit;text-wrap:balance}
.sample-page .by{color:#6a6f7a;font-size:13px;margin:0 0 20px}.sample-page p{margin:0 0 14px}
.sample-page figure{margin:0 0 20px;border-radius:8px;overflow:hidden}.sample-page figure svg{display:block;width:100%;height:270px}
.sample-page ul{list-style:none;margin:0 0 26px!important;padding:0;display:grid;gap:12px}
.sample-page li{display:grid;grid-template-columns:88px 1fr 44px;align-items:center;gap:10px;font-size:13px}
.sample-page li i{height:16px;border-radius:4px;background:var(--c)}.sample-page li b{font-variant-numeric:tabular-nums}
.sample-page.dark{--a:#24272d;--b:#343840;--c:#666d79;background:#17191d;color:#e7e8ea}.sample-page.dark nav{border-color:#2c2f36;color:#9297a3}.sample-page.dark nav b{color:#e7e8ea}
.sample-page.dark .by{color:#9297a3}
.sample-lights{position:fixed;left:20px;top:20px;display:flex;gap:8px;z-index:2147483000}.sample-lights i{width:12px;height:12px;border-radius:50%;background:#b8bbc2}
`;

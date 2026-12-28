// History stays in the app. A theme can open the panel but never receives a file name, path or history result.
import { panelRoot, placePanel } from '../panel-root.ts';
import type { Rt } from '../runtime.ts';
import { PANEL_STYLE, panelTheme } from '../easel-style.ts';
import { easelLink } from '../easel-art.ts';
import { checkIconUrl } from '../sanitize.ts';
import * as V from '../../../../extension/shared/view.ts';
import type { State } from '../../../../types/margin';
import { downloadWords, fileSize, progressBar, PROGRESS_STYLE, type Download } from './downloads.ts';

type Activity = { kind: string, title: string, at: number, url?: string, id?: string, size?: number };
// A picture or video in the person's Desktop, Documents or Downloads (Margin.app's `media`, Arc's Media): an opaque id,
// never a path; `local` false when it's in iCloud only (no thumbnail: never fetched for one).
type Media = { id: string, kind: 'image' | 'video', title: string, at: number, size: number, folder: string, local: boolean };
const labels: Record<string, string> = {
  video: 'Video', audio: 'Audio', request: 'Download requested', file: 'File', image: 'Image', movie: 'Movie', music: 'Audio file',
};
const style = PANEL_STYLE + PROGRESS_STYLE + `
dialog[open]{display:grid;place-items:center}
main{width:min(670px,100%);height:min(720px,100%);min-width:0}
header{gap:8px;padding:14px}
button[aria-pressed=true]{background:var(--m-surface);box-shadow:var(--m-lift)}
header input{flex:1;min-width:120px;background:var(--m-surface);border:var(--m-edge);user-select:text;-webkit-user-select:text}
header input::placeholder{color:currentColor;opacity:.62}
nav,footer{padding:8px 14px;flex-wrap:wrap}
nav{border-bottom:var(--m-edge)}
nav small{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
small,output{font-size:12px;opacity:.86}
section{flex:1;min-height:0;overflow:auto;padding:0 12px 12px}
.row{position:relative;gap:0;border-radius:calc(var(--m-r)*.62)}
.row>button:first-child{flex:1;min-width:0;gap:12px;justify-content:flex-start;text-align:left;padding:10px}
.row>button+button{position:absolute;right:6px;display:none;padding:6px;min-height:30px}
.row:is(:hover,:focus-within)>button+button{display:inline-flex}
.row:is(:hover,:focus-within)>button:not(:last-child){background:var(--m-line);padding-right:44px}
.row .bar{margin-top:6px}
strong,small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
span{flex:1;min-width:0}
b{flex:none;display:grid;place-items:center;width:34px;height:34px;border-radius:var(--m-r);background:color-mix(in srgb,var(--m-tint) 38%,var(--m-surface));font-size:18px}
h3{font-size:12px;margin:16px 10px 6px;opacity:.75}
p{margin:15% 20px;text-align:center}
footer{border-top:var(--m-edge)}
dialog.docked[open]{display:flex;position:absolute;inset:0;margin:0;background:none;padding:0;color:inherit;--m-line:color-mix(in srgb,currentColor 11%,transparent)}
.docked main{width:100%;height:100%;border:0;background:none;border-radius:0;box-shadow:none}
dialog.docked header,dialog.docked nav{background:none;box-shadow:none;padding:9px 10px;gap:4px;border:0}
.docked header strong{flex:1;font-size:17px;letter-spacing:-.4px;padding-left:6px}
.docked header input{flex:1 0 100%;min-width:0;background:color-mix(in srgb,currentColor 8%,transparent);border:0;font-weight:400;padding:9px 12px}
.docked header input::placeholder{color:light-dark(color-mix(in srgb,currentColor 74%,transparent),color-mix(in srgb,currentColor 94%,transparent));opacity:1}
.docked header input:focus-visible{outline:1.5px solid color-mix(in srgb,currentColor 26%,transparent);outline-offset:-1px}
.docked section{padding:0 8px;overscroll-behavior:contain}
.docked .row>button:first-child{font-size:14px;gap:10px;padding:9px}
.docked section strong{font-weight:540}
.docked section small{margin-top:2px}
.docked b{width:29px;height:31px;font-weight:500;border-radius:8px;background:var(--m-line)}
.docked h3{margin:12px 8px 3px}
.docked :is(header,nav,footer) button{font-size:12px;min-height:27px;padding:5px 7px}
.docked footer{padding:9px;gap:2px}
.docked footer output{display:block;flex-basis:100%;padding:4px 7px}
.docked nav small{min-width:55px}
.docked output:empty{display:none}
.docked nav{order:1}
.visit{position:relative}
.visit>button{width:100%;justify-content:flex-start;gap:12px;padding:8px 44px 8px 10px;text-align:left}
.visit>.remove{position:absolute;right:8px;top:50%;translate:0 -50%;justify-content:center;width:28px;height:28px;min-height:0;padding:0;font-size:13px;opacity:0}
.visit:is(:hover,:focus-within)>.remove{opacity:.75}
.visit b{font-size:14px;font-weight:600}
.visit img{width:18px;height:18px;border-radius:4px}
.docked main{overflow:auto}
.docked section{min-height:92px}
[hidden]{display:none}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:6px;padding:0 2px 8px}
.grid>button{position:relative;display:block;aspect-ratio:1;width:100%;min-height:0;padding:0;border:0;border-radius:9px;overflow:hidden;background:var(--m-line,color-mix(in srgb,currentColor 11%,transparent))}
.grid>button:focus-visible{outline:2px solid var(--accent,#2876dc);outline-offset:1px}
.grid img{display:block;width:100%;height:100%;object-fit:cover}
.grid>button>em{position:absolute;inset:0;display:grid;place-items:center;font-style:normal;font-size:22px;opacity:.45}
.grid>button>i{position:absolute;right:6px;bottom:6px;display:grid;place-items:center;min-width:22px;height:18px;padding:0 5px;border-radius:9px;background:#0009;color:#fff;font-style:normal;font-size:10px}
.empty{margin:18% 24px 0;text-align:center}
.empty strong{white-space:normal;font-size:15px;margin-bottom:6px}
.empty small{white-space:normal;margin-bottom:14px}
.empty button{margin:0 auto 6px;display:flex}
.empty button:not(.primary){font-size:12px;opacity:.8}
.note{display:flex;align-items:center;gap:8px;margin:4px 2px 8px;padding:9px 11px;border-radius:9px;background:var(--m-line);font-size:12px;line-height:1.35}
.note button{flex:none;font-size:12px;min-height:26px;padding:4px 8px;background:var(--m-surface)}
`;

export function installActivity(rt: Rt) {
  let close: (() => void) | null = null, docked = false; // (the open one is the Library's own)
  // The last list of the folders' pictures, and their thumbnails: shown at once, the folders read again behind it.
  const kept = { pictures: null as Media[] | null, refused: [] as string[], thumbs: new Map<string, string>() };
  const { doc, win } = rt;
  const dock = (downloads: boolean, node: HTMLElement) => { let field: HTMLInputElement | null = null; open(downloads, node, (f) => { field = f; }); return field; };
  /** `visits`: every page visited (View History), beside the media and the downloads. */
  function open(downloads: boolean, dock?: HTMLElement, drawn?: (search: HTMLInputElement) => void, visits = false) {
    if (close && docked && !dock) close();
    if (close || rt.behaviors.easels.busy() || rt.behaviors.boosts.busy()) return false;
    rt.behaviors.menus.close();
    if (!dock) rt.behaviors.ends.closeLibrary();
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
      const node = doc.createElement(tag);
      node.textContent = text;
      return node;
    };
    const host = el('div');
    host.setAttribute('data-activity', '');
    const shadow = panelRoot(host, rt, 'activity', style);
    const dialog = el('dialog');
    panelTheme(dialog, rt.themeInfo.id, rt.state?.settings);
    dialog.style.setProperty('--m-tint', rt.vm?.space.color || '#bcc2fc');
    const appearance = rt.view.rootElement()?.getAttribute('m-appearance');
    if (appearance === 'light' || appearance === 'dark') dialog.style.colorScheme = appearance;
    const main = el('main'), header = el('header'), nav = el('nav'), footer = el('footer'), list = el('section');
    const search = el('input'), status = el('output'), folder = el('small');
    const folders = !!rt.host.platform.features?.mediaFolders;
    let files: Activity[] = [], rows: Activity[] = [];
    let version = 0, timer = 0, filter = 'all', off = false, loadingFiles = false;
    // The downloads folder: shown, not yet (the person hasn't said), or not readable (macOS refused it; gone).
    let shows: 'yes' | 'ask' | 'refused' | 'missing' | null = null;
    // Media where the app reads the folders: Arc's, the pictures and videos in the three folders, as a grid (else the pages that
    // played, from history).
    let pictures = kept.pictures, mediaAllowed = !!pictures, mediaMode = false;
    const { thumbs } = kept, asked = new Set<string>();
    let wanted: string[] = [], thumbTimer = 0;
    const seen = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { const id = (e.target as HTMLElement).dataset.id!; if (!asked.has(id)) { asked.add(id); wanted.push(id); } }
      if (wanted.length && !thumbTimer) thumbTimer = win.setTimeout(fetchThumbs, 30);
    }, { root: list, rootMargin: '240px 0px' });
    async function fetchThumbs() {
      thumbTimer = 0;
      const ids = wanted.splice(0, 60);
      if (wanted.length) thumbTimer = win.setTimeout(fetchThumbs, 30);
      const res = await send('media', { thumbs: ids, size: 120 });
      if (!host.isConnected) return;
      for (const [id, url] of Object.entries(res?.thumbs ?? {})) {
        if (typeof url !== 'string' || !/^data:image\/(jpeg|png);base64,/.test(url)) continue;
        thumbs.set(id, url);
        const tile = list.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
        if (tile) showThumb(tile, url);
      }
    }
    function showThumb(tile: HTMLElement, url: string) {
      const img = tile.querySelector('img') ?? el('img');
      img.alt = '';
      img.src = url;
      tile.querySelector('em')?.remove();
      if (!img.parentNode) tile.prepend(img);
    }
    async function readMedia(p: Record<string, boolean> = {}) {
      const ticket = ++version;
      const res = await send('media', p);
      if (ticket !== version || !host.isConnected) return;
      if (!res) { status.textContent = 'Couldn’t read your folders. Try Refresh.'; if (!pictures) list.replaceChildren(); return; }
      mediaAllowed = res.allowed === true;
      const same = JSON.stringify(res.rows) === JSON.stringify(pictures) && !!list.querySelector('.grid');
      pictures = Array.isArray(res.rows) ? res.rows : [];
      kept.pictures = mediaAllowed ? pictures : null;
      kept.refused = Array.isArray(res.refused) ? res.refused.map(String) : [];
      for (const id of thumbs.keys()) if (!pictures!.some(m => m.id === id)) thumbs.delete(id);
      sayMedia();
      if (!same) drawMedia();
    }
    function sayMedia() {
      status.textContent = '';
      folder.textContent = !mediaAllowed ? '' : !pictures ? 'Desktop, Documents and Downloads' : pictures.length + (pictures.length === 1 ? ' picture or video' : ' pictures and videos');
      rt.view.help(folder, 'From Desktop, Documents and Downloads');
      nav.hidden = !mediaAllowed;
      forget.hidden = !mediaAllowed;
    }
    // (macOS asks once; after a Don't Allow only System Settings changes it.)
    function refusedNote(names: string[]) {
      const note = el('div'), list = names.length > 2 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names.join(' and ');
      note.className = 'note';
      note.append(el('span', 'macOS isn’t letting Margin read ' + list + '.'), button('Open System Settings', () => void send('folderPrivacy', {})));
      return note;
    }
    function drawMedia() {
      seen.disconnect();
      const query = search.value.trim().toLowerCase();
      const result = doc.createDocumentFragment();
      if (mediaAllowed && kept.refused.length) result.append(refusedNote(kept.refused));
      if (!mediaAllowed) {
        const box = el('div');
        box.className = 'empty';
        const allow = button('Show Media from These Folders', () => void readMedia({ allow: true }));
        allow.className = 'primary';
        box.append(el('strong', 'Nothing here yet!'), el('small', 'Save media to your Documents, Desktop, and Download Folders to see them here.'), allow);
        list.replaceChildren(box);
        return;
      }
      const found = (pictures ?? []).filter(m => (filter === 'all' || (filter === 'images' ? m.kind === 'image' : m.kind === 'video'))
        && m.title.toLowerCase().includes(query));
      let previous = '', grid: HTMLElement | null = null;
      for (const m of found) {
        const day = new Date(m.at).toLocaleDateString(undefined, { dateStyle: 'medium' });
        if (day !== previous || !grid) {
          result.append(el('h3', day));
          grid = el('div');
          grid.className = 'grid';
          result.append(grid);
        }
        previous = day;
        const tile = el('button');
        tile.type = 'button';
        // (Opened in its app; with ⌘, shown in the Finder.)
        tile.onclick = async (e) => {
          const res = await send('media', e.metaKey ? { reveal: m.id } : { open: m.id });
          if (!res?.ok) status.textContent = 'File unavailable. Refresh the list.';
        };
        tile.dataset.id = m.id;
        tile.setAttribute('aria-label', m.title + (m.kind === 'video' ? ', video' : ''));
        rt.view.help(tile, m.title);
        const known = thumbs.get(m.id);
        if (known) showThumb(tile, known);
        else tile.append(el('em', m.kind === 'video' ? '▶' : '▧'));
        if (m.kind === 'video') tile.append(el('i', '▶'));
        if (m.local && !known) seen.observe(tile);
        grid!.append(tile);
      }
      if (!found.length && kept.refused.length < 3) {
        const box = el('div');
        box.className = 'empty';
        box.append(el('strong', query || filter !== 'all' ? 'No matches' : 'Nothing here yet!'),
          el('small', query || filter !== 'all' ? '' : 'Save media to your Documents, Desktop, and Download Folders to see them here.'));
        result.append(box);
      }
      list.replaceChildren(result);
    }
    const send = async (type: string, payload: object) => {
      try { return await rt.host.send(type, payload); } catch { return null; }
    };
    const dismiss = () => {
      win.clearTimeout(timer);
      win.clearTimeout(thumbTimer);
      seen.disconnect();
      unfollow();
      version++;
      if (!dock) dialog.close();
      host.remove();
      close = null;
      docked = false;
      if (!dock) rt.panelChanged();
    };
    const button = (label: string, action: () => void) => {
      const b = el('button', label);
      b.onclick = action;
      return b;
    };
    const visited = button('History', () => switchTo(false, true)), media = button('Media', () => switchTo(false)), saved = button('Downloads', () => switchTo(true));
    const choose = button('Change…', () => void refreshFiles({ choose: true }));
    choose.setAttribute('aria-label', 'Choose another folder');
    rt.view.help(choose, 'Choose another folder');
    const forget = button('Stop Showing', () => void (mediaMode ? readMedia({ forget: true }) : refreshFiles({ forget: true })));
    const refresh = button('Refresh', () => { void read(); void refreshFiles({}); });
    const done = button('Done', dismiss);
    done.className = 'primary';
    header.append(visited, media, saved, search, done);
    nav.append(folder, choose, forget);
    status.setAttribute('aria-live', 'polite');
    search.type = 'search';
    // Today and yesterday by name, a day before them by its date.
    function dayName(date: Date) {
      const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86_400_000);
      return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    }
    // A page visited: opened in a new tab (behind with ⌘), or deleted from the history as the command bar's ✕ does.
    function visit(row: Activity, date: Date) {
      const line = el('div');
      line.className = 'visit';
      const url = row.url!;
      const b = button('', () => {});
      b.onclick = (e) => {
        const behind = e.metaKey || e.ctrlKey;
        if (!behind) dismiss();
        void rt.send('newTab', { windowId: rt.windowId() ?? undefined, url, ...(behind ? { background: true } : {}) });
      };
      const text = el('span'), at = new URL(url), glyph = el('b');
      const address = (at.host + at.pathname + at.search).replace(/^www\./, '').replace(/\/$/, '');
      text.append(el('strong', row.title || address), el('small', date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' · ' + address));
      const icon = rt.state ? V.iconFor(rt.state as State, { url }) : null;
      if (icon && checkIconUrl(icon)) {
        const img = el('img');
        img.alt = '';
        img.src = icon;
        glyph.append(img);
      } else glyph.textContent = V.letterAvatar(at.hostname.replace(/^www\./, '')).letter;
      glyph.setAttribute('aria-hidden', 'true');
      b.append(glyph, text);
      rt.view.help(b, url);
      const remove = button('✕', () => {
        const place = rows.indexOf(row);
        rt.host.forgetHistory?.(url);
        rows.splice(place, 1);
        draw();
        (list.querySelectorAll<HTMLElement>('.remove')[Math.min(place, rows.length - 1)] ?? search).focus();
      });
      remove.className = 'remove';
      remove.setAttribute('aria-label', 'Delete ' + (row.title || address) + ' from history');
      line.append(b, remove);
      return line;
    }
    const glyphs: Record<string, string> = { video:'▶', audio:'♫', music:'♫', movie:'▶', image:'▧', request:'↓' };
    // One row: what pressing it does, and for a file a button beside it that shows it in the Finder (as ⌘ does).
    function rowOf(kind: string, title: string, detail: string, help: string, run: (e: MouseEvent) => void) {
      const row = el('div'), b = el('button'), text = el('span'), glyph = el('b', glyphs[kind] ?? '▤');
      row.className = 'row';
      b.onclick = run;
      text.append(el('strong', title), el('small', detail));
      glyph.setAttribute('aria-hidden', 'true');
      b.append(glyph, text);
      rt.view.help(b, help);
      row.append(b);
      return row;
    }
    async function file(id: string, reveal: boolean) {
      const res = await send('downloads', reveal ? { reveal: id } : { open: id });
      if (!res?.ok) status.textContent = 'That file isn’t there any more.';
    }
    const comingRow = (d: Download) => {
      const row = rowOf('request', d.title || 'Downloading…', downloadWords(d), d.title || 'Downloading', () => {});
      row.dataset.coming = d.id;
      const b = row.querySelector('button')!;
      b.disabled = true;
      b.style.opacity = '1';
      b.querySelector('span')!.append(progressBar(doc, d));
      return row;
    };
    const coming = () => (downloads && folders ? (rt.behaviors.downloads.items() as Download[]).filter(d => !d.done) : []);
    // What's coming, on top: moved on in place, the list read again as one is done.
    const unfollow = rt.behaviors.downloads.follow(() => {
      if (!downloads || !folders || filter !== 'all' || shows === null) return;
      const query = shows === 'yes' ? search.value.trim().toLowerCase() : '';
      const now = coming().filter(d => d.title.toLowerCase().includes(query)), drawn = [...list.querySelectorAll<HTMLElement>('[data-coming]')];
      if (now.map(d => d.id).join() !== drawn.map(r => r.dataset.coming).join()) {
        draw();
        if (drawn.some(r => !now.some(d => d.id === r.dataset.coming))) void refreshFiles({}); // (its file is there now)
        return;
      }
      now.forEach((d, i) => {
        drawn[i].querySelector('strong')!.textContent = d.title || 'Downloading…';
        drawn[i].querySelector('small')!.textContent = downloadWords(d);
        progressBar(doc, d, drawn[i].querySelector('.bar'));
      });
    });
    function draw() {
      if (mediaMode) return drawMedia();
      const pages = !folders || !downloads || filter === 'pages';
      const query = search.value.trim().toLowerCase();
      if (!visits && !pages && shows === null) return; // (being read)
      if (!visits && !pages && shows !== 'yes') return drawAsk();
      // (What history found is by the core, a page's address too: a page visited isn't asked for again here.)
      const found = visits ? [...rows] : (pages ? rows : files).filter(r => `${r.title} ${r.url ?? ''}`.toLowerCase().includes(query))
        .filter(r => downloads || filter === 'all' || (filter === 'video' ? ['video','movie'].includes(r.kind) : ['audio','music'].includes(r.kind)));
      found
        .sort((a,b) => b.at - a.at);
      const result = doc.createDocumentFragment();
      const now = pages ? [] : coming().filter(d => d.title.toLowerCase().includes(query));
      if (now.length) result.append(el('h3', 'Downloading'), ...now.map(comingRow));
      let previous = '';
      for (const row of found) {
        const date = new Date(row.at);
        const day = visits ? dayName(date) : date.toLocaleDateString(undefined, { dateStyle: 'medium' });
        if (day !== previous) result.append(el('h3', day));
        previous = day;
        if (visits) { result.append(visit(row, date)); continue; }
        const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        const id = row.id;
        if (id) {
          const line = rowOf(row.kind, row.title, fileSize(row.size ?? 0) + ' · ' + time, row.title, e => void file(id, e.metaKey));
          const show = el('button');
          show.append(finder());
          show.setAttribute('aria-label', 'Show in Finder');
          rt.view.help(show, 'Show in Finder');
          show.onclick = () => void file(id, true);
          line.append(show);
          result.append(line);
        } else {
          const site = new URL(row.url!).hostname;
          result.append(rowOf(row.kind, row.title || site, (dock ? site : labels[row.kind] + ' · ' + site) + ' · ' + time, 'Preview page', () => {
            const url = easelLink(row.url ?? '');
            if (url) { if (dock) rt.behaviors.ends.closeLibrary(); else dismiss(); rt.behaviors.card.openAt({ url }); }
          }));
        }
      }
      if (!found.length && !now.length) {
        const box = el('div');
        box.className = 'empty';
        const [title, text] = query ? ['No matches', ''] : pages && off ? ['Nothing here yet!', 'Keep history is off in Settings, so Margin doesn’t remember these pages.']
          : visits ? ['Nothing here yet!', 'Pages you visit will appear here.']
          : visits ? ['Nothing here yet!', 'Pages you visit will appear here.'] : !downloads ? ['Nothing here yet!', 'Pages playing video or audio will appear here.']
          : pages ? ['Nothing here yet!', 'Pages you download a file from will appear here.'] : ['Nothing here yet!', 'Come back after you’ve found some cool stuff to save.'];
        box.append(el('strong', title), el('small', text));
        result.append(box);
      }
      const top = list.scrollTop;
      list.replaceChildren(result);
      list.scrollTop = top;
    }
    // No folder shown yet, or one Margin can't read: what to do about it.
    function drawAsk() {
      const box = el('div');
      box.className = 'empty';
      const main = (label: string, run: () => void) => { const b = button(label, run); b.className = 'primary'; return b; };
      const other = button('Choose Another Folder…', () => void refreshFiles({ choose: true }));
      if (shows === 'refused') box.append(el('strong', 'Margin can’t see your downloads'), el('small', 'macOS isn’t letting Margin read this folder. Turn it on for Margin in System Settings, under Files & Folders.'),
        main('Open System Settings', () => void send('folderPrivacy', {})), other);
      else if (shows === 'missing') box.append(el('strong', 'That folder isn’t there'), el('small', 'It may have been moved, or be on a disk that isn’t connected.'), main('Show My Downloads', () => void refreshFiles({ allow: true })), other);
      else box.append(el('strong', 'Your downloads, here'), el('small', 'See your Downloads folder in the Library, and each download as it comes in.'), main('Show My Downloads', () => void refreshFiles({ allow: true })), other);
      list.replaceChildren(...coming().map(comingRow), box);
    }
    const finder = () => {
      const ns = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(ns, 'svg'), path = doc.createElementNS(ns, 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('style', 'width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round');
      path.setAttribute('d', 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.2 15.2 20 20');
      svg.append(path);
      return svg;
    };
    async function refreshFiles(p: Record<string, boolean>) {
      if (!folders || !downloads || loadingFiles) return;
      loadingFiles = choose.disabled = forget.disabled = true;
      const res = await send('downloads', p);
      loadingFiles = choose.disabled = forget.disabled = false;
      if (!host.isConnected) return;
      files = Array.isArray(res?.rows) ? res.rows : [];
      shows = !res || res.allowed !== true ? 'ask' : res.error === 'refused' ? 'refused' : res.error ? 'missing' : 'yes';
      for (const item of Array.isArray(res?.running) ? res.running : []) rt.behaviors.downloads.receive(item);
      if (mediaMode) return;
      sayFolder(res?.folder);
      draw();
    }
    let folderName = '';
    function sayFolder(name?: unknown) {
      if (typeof name === 'string') folderName = name;
      folder.textContent = shows === 'yes' ? folderName + ' · ' + files.length + (files.length === 1 ? ' file' : ' files') : '';
      folder.removeAttribute('data-help');
      choose.hidden = shows !== 'yes';
      forget.hidden = shows !== 'yes' && shows !== 'refused' && shows !== 'missing';
      nav.hidden = !folders || shows === 'ask' || shows === null;
      status.textContent = '';
    }
    async function read() {
      if (mediaMode) return readMedia();
      if (downloads && folders && filter !== 'pages') return;
      const ticket = ++version;
      const answer = await send('history.activity', { kind: visits ? 'pages' : downloads ? 'downloads' : 'media', query: search.value });
      if (ticket !== version || !host.isConnected) return;
      rows = Array.isArray(answer?.rows) ? answer.rows.filter((r: Activity) => !!easelLink(r.url ?? '')) : [];
      off = !!answer?.off;
      status.textContent = !answer ? 'History unavailable.' : downloads ? '' : off ? 'Keep history is off.' : visits ? 'Kept for 90 days, only on this computer' : 'Recently played in Margin';
      draw();
    }
    function switchTo(next: boolean, all = false) {
      win.clearTimeout(timer);
      downloads = next;
      visits = all;
      mediaMode = !next && !all && folders;
      dialog.setAttribute('aria-label', all ? 'History' : 'Media and downloads');
      filter = 'all';
      seen.disconnect();
      choose.hidden = mediaMode;
      nav.hidden = !folders || all;
      rows = [];
      search.value = '';
      search.placeholder = visits ? 'Search history' : downloads ? 'Search downloads' : 'Search media';
      search.setAttribute('aria-label', search.placeholder);
      visited.setAttribute('aria-pressed', String(visits));
      media.setAttribute('aria-pressed', String(!downloads && !visits));
      saved.setAttribute('aria-pressed', String(downloads));
      const filters: [string, string][] = visits ? [] : downloads ? (folders ? [['all', 'Files'], ['pages', 'Pages You Downloaded From']] : [])
        : mediaMode ? [['all', 'All'], ['images', 'Images'], ['videos', 'Videos']] : [['all', 'All'], ['video', 'Video'], ['audio', 'Audio']];
      footer.replaceChildren(...filters.map(([f, label]) => {
        const b = button(label, () => {
          filter = f;
          for (const child of footer.querySelectorAll('[aria-pressed]')) child.setAttribute('aria-pressed', String(child === b));
          if (downloads) sayFolder();
          if (downloads && f === 'pages') void read(); else draw();
        });
        b.setAttribute('aria-pressed', String(filter === f));
        return b;
      }), ...(dock ? [] : [refresh]), status);
      if (mediaMode && pictures) { sayMedia(); drawMedia(); } else list.replaceChildren(el('p', 'Loading…'));
      if (downloads && folders) { sayFolder(); void refreshFiles({}); } else void read();
    }
    search.oninput = () => {
      if (mediaMode || (downloads && folders && filter !== 'pages')) return draw(); // (the list as read: only what shows changes)
      version++; win.clearTimeout(timer); timer = win.setTimeout(read, 100);
    };
    close = dismiss;
    dialog.oncancel = e => { e.preventDefault(); dismiss(); };
    dialog.onkeydown = e => e.stopPropagation();
    dialog.onclick = e => { if (!dock && e.target === dialog) dismiss(); };
    main.append(header, nav, list, footer);
    dialog.append(main);
    shadow.append(dialog);
    if (dock) {
      header.replaceChildren(el('strong', downloads ? 'Downloads' : 'Media'), refresh, search);
      dialog.setAttribute('open', '');
      dialog.className = 'docked';
      host.style.display = 'contents';
      dock.append(host);
      dialog.onkeydown = e => {
        e.stopPropagation();
        if (e.key !== 'Escape' || e.isComposing) return;
        e.preventDefault();
        if (search.value) { win.clearTimeout(timer); search.value = ''; draw(); void read(); }
        else rt.dispatch('library.close', undefined, 'behavior');
      };
    } else {
      placePanel(host, rt);
      dialog.showModal();
      rt.panelChanged();
    }
    docked = !!dock;
    drawn?.(search);
    switchTo(downloads, visits);
    if (!dock) search.focus();
    return true;
  }
  // (In the Library it's a part of it, beside the page: only the panel over the whole window takes the keys and the pointer.)
  return { open: (downloads: boolean) => open(downloads), visited: () => open(false, undefined, undefined, true), dock, busy: () => !!close && !docked, destroy: () => close?.(),
    rect: () => close && !docked ? [0, 0, win.innerWidth, win.innerHeight] : null };
}

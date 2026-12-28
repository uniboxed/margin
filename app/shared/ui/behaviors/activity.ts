// History stays in the app. A theme can open the panel but never receives a file name, path or history result.
import { panelRoot, placePanel } from '../panel-root.ts';
import type { Rt } from '../runtime.ts';
import { PANEL_STYLE, panelTheme } from '../easel-style.ts';
import { easelLink } from '../easel-art.ts';
import { checkIconUrl } from '../sanitize.ts';
import * as V from '../../../../extension/shared/view.ts';
import type { State } from '../../../../types/margin';

type Activity = { kind: string, title: string, at: number, url?: string, id?: string, size?: number };
// A picture or video in the person's Desktop, Documents or Downloads (Margin.app's `media`, Arc's Media): an opaque id,
// never a path; `local` false when it's in iCloud only (no thumbnail: never fetched for one).
type Media = { id: string, kind: 'image' | 'video', title: string, at: number, size: number, folder: string, local: boolean };
const labels: Record<string, string> = {
  video: 'Video', audio: 'Audio', request: 'Download requested', file: 'File', image: 'Image', movie: 'Movie', music: 'Audio file',
};
const style = PANEL_STYLE + `
dialog[open]{display:grid;place-items:center}
main{width:min(670px,100%);height:min(720px,100%);min-width:0}
header{gap:8px;padding:14px}
button[aria-pressed=true]{background:var(--m-surface);box-shadow:var(--m-lift)}
header input{flex:1;min-width:120px;background:var(--m-surface);border:var(--m-edge);user-select:text;-webkit-user-select:text}
nav,footer{padding:8px 14px;flex-wrap:wrap}
nav{border-bottom:var(--m-edge)}
nav small{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
small,output{font-size:12px;opacity:.86}
section{flex:1;min-height:0;overflow:auto;padding:0 12px 12px}
section>button{width:100%;gap:12px;justify-content:flex-start;text-align:left;padding:10px}
strong,small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
span{flex:1;min-width:0}
b{display:grid;place-items:center;width:34px;height:34px;border-radius:var(--m-r);background:color-mix(in srgb,var(--m-tint) 38%,var(--m-surface));font-size:18px}
h3{font-size:12px;margin:16px 10px 6px;opacity:.86}
p{margin:15% 20px;text-align:center}
footer{border-top:var(--m-edge)}
dialog.docked[open]{display:flex;position:absolute;inset:0;margin:0;background:none;padding:0;color:inherit;--m-line:color-mix(in srgb,currentColor 11%,transparent)}
.docked main{width:100%;height:100%;border:0;background:none;border-radius:0;box-shadow:none}
dialog.docked header,dialog.docked nav{background:none;box-shadow:none;padding:9px 10px;gap:4px;border:0}
.docked header strong{flex:1;font-size:17px;letter-spacing:-.4px;padding-left:6px}
.docked header input{flex:1 0 100%;min-width:0;background:color-mix(in srgb,currentColor 8%,transparent);border:0;font-weight:400;padding:9px 12px}
.docked header input::placeholder{color:light-dark(color-mix(in srgb,currentColor 74%,transparent),color-mix(in srgb,currentColor 94%,transparent))}
.docked section{padding:0 8px;overscroll-behavior:contain}
.docked section>button{font-size:14px;gap:10px;padding:9px}
.docked section strong{font-weight:540}
.docked section small{margin-top:2px}
.docked b{width:29px;height:31px;font-weight:500;border-radius:8px;background:var(--m-line)}
.docked h3{margin:12px 8px 3px}
.docked :is(header,nav,footer) button{font-size:12px;min-height:27px;padding:5px 7px}
.docked footer{padding:9px;gap:2px}
.docked footer output{display:block;flex-basis:100%;padding:4px 7px}
.docked nav small{min-width:55px}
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
`;

export function installActivity(rt: Rt) {
  let close: (() => void) | null = null;
  let docked = false; // the open one is the Library's own
  const { doc, win } = rt;
  /** `pages`: every page visited (View History), beside the media and the downloads. */
  function open(downloads: boolean, dock?: HTMLElement, pages = false) {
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
    // Media where the app reads the folders: Arc's, the pictures and videos in the three folders, as a grid (else the pages that
    // played, from history).
    let pictures: Media[] | null = null, mediaAllowed = false, mediaMode = false;
    const thumbs = new Map<string, string>(), asked = new Set<string>();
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
      mediaAllowed = res?.allowed === true;
      pictures = Array.isArray(res?.rows) ? res.rows : [];
      status.textContent = !res ? 'Media unavailable.' : res.error === 'busy' ? 'Still reading…' : mediaAllowed ? pictures!.length + ' in Desktop, Documents and Downloads' : '';
      folder.textContent = mediaAllowed ? 'Desktop, Documents and Downloads' : 'Not shown yet';
      forget.hidden = !mediaAllowed;
      drawMedia();
    }
    function drawMedia() {
      seen.disconnect();
      const query = search.value.trim().toLowerCase();
      const result = doc.createDocumentFragment();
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
      if (!found.length) {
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
      version++;
      if (!dock) dialog.close();
      host.remove();
      close = null;
      if (!dock) rt.panelChanged();
    };
    const button = (label: string, action: () => void) => {
      const b = el('button', label);
      b.onclick = action;
      return b;
    };
    const visited = button('History', () => switchTo(false, true)), media = button('Media', () => switchTo(false)), saved = button('Downloads', () => switchTo(true));
    const choose = button('Choose folder…', () => void refreshFiles({ choose: true }));
    const forget = button('Disconnect', () => void (mediaMode ? readMedia({ forget: true }) : refreshFiles({ forget: true })));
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
    function draw() {
      if (mediaMode) return drawMedia();
      const query = search.value.trim().toLowerCase();
      const found = [...(pages ? [] : files).filter(f => (downloads || f.kind !== 'file') && f.title.toLowerCase().includes(query)), ...rows]
        .filter(r => filter === 'all' || (filter === 'files' ? !!r.id : filter === 'requests' ? r.kind === 'request'
          : filter === 'video' ? ['video','movie'].includes(r.kind) : filter === 'audio' ? ['audio','music'].includes(r.kind) : r.kind === filter))
        .sort((a,b) => b.at - a.at);
      const result = doc.createDocumentFragment();
      let previous = '';
      for (const row of found) {
        const date = new Date(row.at);
        const day = pages ? dayName(date) : date.toLocaleDateString(undefined, { dateStyle: 'medium' });
        if (day !== previous) result.append(el('h3', day));
        previous = day;
        if (pages) { result.append(visit(row, date)); continue; }
        const b = button('', async () => {
          if (row.id) {
            const res = await send('downloads', { reveal: row.id });
            if (!res?.ok) status.textContent = 'File unavailable. Refresh the list.';
          } else {
            const url = easelLink(row.url ?? '');
            if (url) { if (dock) rt.behaviors.ends.closeLibrary(); else dismiss(); rt.behaviors.card.openAt({ url }); }
          }
        });
        const text = el('span');
        const detail = row.id ? Math.ceil((row.size ?? 0) / 1024).toLocaleString() + ' KB' : new URL(row.url!).hostname;
        text.append(el('strong', row.title || detail), el('small', (dock ? detail : labels[row.kind] + ' · ' + detail) + ' · ' + date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })));
        const glyph = el('b', ({ video:'▶', audio:'♫', music:'♫', movie:'▶', image:'▧', request:'↓' } as Record<string,string>)[row.kind] ?? '▤');
        glyph.setAttribute('aria-hidden','true');
        b.append(glyph, text);
        const help = row.id ? 'Show in Finder' : 'Preview page';
        rt.view.help(b, help);
        if (!dock) b.append(el('small', help));
        result.append(b);
      }
      if (!found.length) result.append(el('p', query || filter !== 'all' ? 'No matches' : off ? 'Keep history is off in Settings.' :
        pages ? 'Pages you visit will appear here.' : downloads ? 'No download requests yet.' : 'Pages playing video or audio will appear here.'));
      list.replaceChildren(result);
    }
    async function refreshFiles(p: Record<string, boolean>) {
      if (!folders || loadingFiles) return;
      loadingFiles = choose.disabled = forget.disabled = true;
      const res = await send('downloads', p);
      loadingFiles = choose.disabled = forget.disabled = false;
      if (!host.isConnected) return;
      files = Array.isArray(res?.rows) ? res.rows : [];
      if (mediaMode) return;
      folder.textContent = res?.error ? 'Couldn’t read this folder' : res?.folder ? 'Folder · ' + res.folder : dock ? 'Local files' : 'Include files from a folder on this Mac';
      forget.hidden = !res?.folder && !res?.error;
      draw();
    }
    async function read() {
      if (mediaMode) return readMedia();
      const ticket = ++version;
      const answer = await send('history.activity', { kind: pages ? 'pages' : downloads ? 'downloads' : 'media', query: search.value });
      if (ticket !== version || !host.isConnected) return;
      rows = Array.isArray(answer?.rows) ? answer.rows.filter((r: Activity) => !!easelLink(r.url ?? '')) : [];
      off = !!answer?.off;
      status.textContent = !answer ? 'History unavailable.' : off ? 'Keep history is off.' : pages ? 'Kept for 90 days, only on this computer' : downloads ? 'Requests show the source page. Files come from your chosen folder.' : 'Recently played in Margin';
      draw();
    }
    function switchTo(next: boolean, all = false) {
      win.clearTimeout(timer);
      downloads = next;
      pages = all;
      mediaMode = !next && !all && folders;
      nav.hidden = !folders || all;
      dialog.setAttribute('aria-label', all ? 'History' : 'Media and downloads');
      filter = 'all';
      seen.disconnect();
      choose.hidden = mediaMode;
      forget.hidden = mediaMode ? !mediaAllowed : forget.hidden;
      forget.textContent = mediaMode ? 'Stop Showing' : 'Disconnect';
      rows = [];
      search.value = '';
      search.placeholder = pages ? 'Search history' : downloads ? 'Search downloads' : 'Search media';
      search.setAttribute('aria-label', search.placeholder);
      visited.setAttribute('aria-pressed', String(pages));
      media.setAttribute('aria-pressed', String(!downloads && !pages));
      saved.setAttribute('aria-pressed', String(downloads));
      const filters = pages ? [] : downloads ? ['all','requests',...(folders ? ['files'] : [])] : mediaMode ? ['all','images','videos'] : ['all','video','audio'];
      footer.replaceChildren(...filters.map(f => {
        const b = button(f[0].toUpperCase() + f.slice(1), () => {
          filter = f;
          for (const child of footer.querySelectorAll('[aria-pressed]')) child.setAttribute('aria-pressed', String(child === b));
          draw();
        });
        b.setAttribute('aria-pressed', String(filter === f));
        return b;
      }), ...(dock ? [] : [refresh]), status);
      list.replaceChildren(el('p', 'Loading…'));
      void read();
    }
    search.oninput = () => {
      if (mediaMode) return drawMedia(); // (the list as read: only what shows changes)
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
        if (search.value) { win.clearTimeout(timer); search.value = ''; void read(); }
        else rt.behaviors.ends.closeLibrary();
      };
    } else {
      placePanel(host, rt);
      dialog.showModal();
      rt.panelChanged();
    }
    docked = !!dock;
    switchTo(downloads, pages);
    void refreshFiles({});
    if (!dock) search.focus();
    return true;
  }
  return { open, busy: () => !!close, destroy: () => close?.(), rect: () => close ? [0, 0, win.innerWidth, win.innerHeight] : null };
}

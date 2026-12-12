// History stays in the app. A theme can open the panel but never receives a file name, path or history result.
import { panelRoot } from '../panel-root.ts';
import type { Rt } from '../runtime.ts';
import { PANEL_STYLE } from '../easel-style.ts';
import { easelLink } from '../easel-art.ts';

type Activity = { kind: string, title: string, at: number, url?: string, id?: string, size?: number };
const labels: Record<string, string> = {
  preview: 'Preview', quick: 'Quick Windows', video: 'Video', audio: 'Audio', request: 'Download requested', file: 'File', image: 'Image', movie: 'Movie', music: 'Audio file',
};
const style = PANEL_STYLE + `
dialog[open]{display:grid;place-items:center}
main{width:min(670px,100%);height:min(720px,100%);min-width:0}
header{gap:8px;padding:14px}
button[aria-pressed=true]{background:var(--surface);box-shadow:var(--lift)}
header input{flex:1;min-width:120px;background:var(--surface);border:var(--edge);user-select:text;-webkit-user-select:text}
nav,footer{padding:8px 14px;flex-wrap:wrap}
nav{border-bottom:var(--edge)}
nav small{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
small,output{font-size:12px;opacity:.78}
section{flex:1;min-height:0;overflow:auto;padding:0 12px 12px}
section>button{width:100%;gap:12px;justify-content:flex-start;text-align:left;padding:10px}
strong,small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
span{flex:1;min-width:0}
b{display:grid;place-items:center;width:34px;height:34px;border-radius:var(--r);background:color-mix(in srgb,var(--tint) 38%,var(--surface));font-size:18px}
h3{font-size:12px;margin:16px 10px 6px;opacity:.75}
p{margin:15% 20px;text-align:center}
footer{border-top:var(--edge)}
dialog.docked[open]{display:flex;position:absolute;inset:0;margin:0;background:none;padding:0;color:inherit;--line:color-mix(in srgb,currentColor 11%,transparent)}
.docked main{width:100%;height:100%;border:0;background:none;border-radius:0;box-shadow:none}
dialog.docked header,dialog.docked nav{background:none;box-shadow:none;padding:9px 10px;gap:4px;border:0}
.docked header strong{flex:1;font-size:17px;letter-spacing:-.4px;padding-left:6px}
.docked header input{flex:1 0 100%;min-width:0;background:var(--line);border:0;font-weight:400;padding:9px 12px}
.docked section{padding:0 8px;overscroll-behavior:contain}
.docked section>button{font-size:14px;gap:10px;padding:9px}
.docked section strong{font-weight:540}
.docked section small{margin-top:2px}
.docked b{width:29px;height:31px;font-weight:500;border-radius:8px;background:var(--line)}
.docked h3{margin:12px 8px 3px}
.docked :is(header,nav,footer) button{font-size:12px;min-height:27px;padding:5px 7px}
.docked footer{padding:9px;gap:2px}
.docked footer output{display:block;flex-basis:100%;padding:4px 7px}
.docked nav small{min-width:55px}
.docked nav{order:1}
.docked main{overflow:auto}
.docked section{min-height:92px}
[hidden]{display:none}
`;

export function installActivity(rt: Rt) {
  let close: (() => void) | null = null;
  const { doc, win, container } = rt;
  function open(downloads: boolean, dock?: HTMLElement, history?: 'preview' | 'quick') {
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
    const shadow = panelRoot(host);
    const dialog = el('dialog');
    dialog.setAttribute('aria-label', history ? labels[history] : 'Media and downloads');
    dialog.dataset.theme = rt.themeInfo.id;
    dialog.style.setProperty('--tint', rt.vm?.space.color || '#bcc2fc');
    const appearance = rt.view.rootElement()?.getAttribute('m-appearance');
    if (appearance === 'light' || appearance === 'dark') dialog.style.colorScheme = appearance;
    const main = el('main'), header = el('header'), nav = el('nav'), footer = el('footer'), list = el('section');
    const search = el('input'), status = el('output'), folder = el('small');
    const mac = !history && rt.host.appWindow && rt.host.platform.os === 'mac';
    let files: Activity[] = [], rows: Activity[] = [];
    let version = 0, timer = 0, filter = 'all', off = false, loadingFiles = false;
    const send = async (type: string, payload: object) => {
      try { return await rt.host.send(type, payload); } catch { return null; }
    };
    const dismiss = () => {
      win.clearTimeout(timer);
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
    const media = button('Media', () => switchTo(false)), saved = button('Downloads', () => switchTo(true));
    const choose = button('Choose folder…', () => void refreshFiles({ choose: true }));
    const forget = button('Disconnect', () => void refreshFiles({ forget: true }));
    const refresh = button('Refresh', () => { void read(); void refreshFiles({}); });
    const done = button('Done', dismiss);
    done.className = 'primary';
    header.append(media, saved, search, done);
    nav.append(folder, choose, forget);
    nav.hidden = !mac;
    status.setAttribute('aria-live', 'polite');
    search.type = 'search';
    function draw() {
      const query = search.value.trim().toLowerCase();
      const found = [...files.filter(f => (downloads || f.kind !== 'file') && f.title.toLowerCase().includes(query)), ...rows]
        .filter(r => filter === 'all' || (filter === 'files' ? !!r.id : filter === 'requests' ? r.kind === 'request'
          : filter === 'video' ? ['video','movie'].includes(r.kind) : filter === 'audio' ? ['audio','music'].includes(r.kind) : r.kind === filter))
        .sort((a,b) => b.at - a.at);
      const result = doc.createDocumentFragment();
      let previous = '';
      for (const row of found) {
        const date = new Date(row.at);
        const day = date.toLocaleDateString(undefined, { dateStyle: 'medium' });
        if (day !== previous) result.append(el('h3', day));
        previous = day;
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
        const glyph = el('b', ({ quick:'□', preview:'◫', video:'▶', audio:'♫', music:'♫', movie:'▶', image:'▧', request:'↓' } as Record<string,string>)[row.kind] ?? '▤');
        glyph.setAttribute('aria-hidden','true');
        b.append(glyph, text);
        b.title = row.id ? 'Show in Finder' : 'Preview page';
        if (!dock) b.append(el('small', b.title));
        result.append(b);
      }
      if (!found.length) result.append(el('p', query || filter !== 'all' ? 'No matches' : off ? 'Keep history is off in Settings.' :
        history ? (history === 'quick' ? 'Pages opened in quick windows will appear here.' : 'Pages opened in preview cards will appear here.') : downloads ? 'No download requests yet.' : 'Pages playing video or audio will appear here.'));
      list.replaceChildren(result);
    }
    async function refreshFiles(p: Record<string, boolean>) {
      if (!mac || loadingFiles) return;
      loadingFiles = choose.disabled = forget.disabled = true;
      const res = await send('downloads', p);
      loadingFiles = choose.disabled = forget.disabled = false;
      if (!host.isConnected) return;
      files = Array.isArray(res?.rows) ? res.rows : [];
      folder.textContent = res?.error ? 'Couldn’t read this folder' : res?.folder ? 'Folder · ' + res.folder : dock ? 'Local files' : 'Include files from a folder on this Mac';
      forget.hidden = !res?.folder && !res?.error;
      draw();
    }
    async function read() {
      const ticket = ++version;
      const answer = await send('history.activity', { kind: history ?? (downloads ? 'downloads' : 'media'), query: search.value });
      if (ticket !== version || !host.isConnected) return;
      rows = Array.isArray(answer?.rows) ? answer.rows.filter((r: Activity) => !!easelLink(r.url ?? '')) : [];
      off = !!answer?.off;
      status.textContent = !answer ? 'History unavailable.' : off ? 'Keep history is off.' : history ? 'Select a page to preview it again.' : downloads ? 'Requests show the source page. Files come from your chosen folder.' : 'Recently played in Margin';
      draw();
    }
    function switchTo(next: boolean) {
      win.clearTimeout(timer);
      downloads = next;
      filter = 'all';
      rows = [];
      search.value = '';
      search.placeholder = history ? 'Search ' + labels[history] : downloads ? 'Search downloads' : 'Search media';
      search.setAttribute('aria-label', search.placeholder);
      media.setAttribute('aria-pressed', String(!downloads));
      saved.setAttribute('aria-pressed', String(downloads));
      const filters = history ? [] : downloads ? ['all','requests',...(mac ? ['files'] : [])] : ['all','video','audio',...(mac ? ['image'] : [])];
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
    search.oninput = () => { version++; win.clearTimeout(timer); timer = win.setTimeout(read, 100); };
    close = dismiss;
    dialog.oncancel = e => { e.preventDefault(); dismiss(); };
    dialog.onkeydown = e => e.stopPropagation();
    dialog.onclick = e => { if (!dock && e.target === dialog) dismiss(); };
    main.append(header, nav, list, footer);
    dialog.append(main);
    shadow.append(el('style', style), dialog);
    if (dock) {
      header.replaceChildren(el('strong', history ? labels[history] : downloads ? 'Downloads' : 'Media'), refresh, search);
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
      (container.nodeType === 9 ? doc.body : container).appendChild(host);
      dialog.showModal();
      rt.panelChanged();
    }
    switchTo(downloads);
    void refreshFiles({});
    if (!dock) search.focus();
    return true;
  }
  return { open, busy: () => !!close, destroy: () => close?.(), rect: () => close ? [0, 0, win.innerWidth, win.innerHeight] : null };
}

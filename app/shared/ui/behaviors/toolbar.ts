// The app's own controls. The page content box (including split panes) starts below the bar.
// A theme can style the bar, but cannot dispatch a screenshot or a Safari command by name.
import type { Rt } from '../runtime.ts';
import type { SpaceChip, ViewModel } from '../view-model.ts';
import type { LoadedTheme } from '../theme-loader.ts';
import { baseSheet } from '../render.ts';
import { checkCssValue } from '../sanitize.ts';
import { toolbarInk } from '../toolbar-tint.ts';
import { drawGlyph, toolGlyphs } from '../compact-glyphs.ts';

type Destination = {
  theme: LoadedTheme, space: SpaceChip, appearance: 'light' | 'dark' | null, palette: Record<string, string> | null,
};

// Keep one set of live buttons. The outer box still belongs to the page for
// layout, clipping and motion. Only its contents take the incoming styles.
function inDestination(bar: HTMLElement, next: Destination, compact: boolean, instant: boolean) {
  const { theme, space, appearance, palette } = next;
  const doc = bar.ownerDocument;
  const slot = doc.createElement('m-page-toolbar');
  slot.style.cssText = 'padding:0;border:0;background:none;box-shadow:none;--m-space-blend:initial;--m-bg:initial;--m-fg:initial;--m-accent:initial';
  const shadow = slot.attachShadow({ mode: 'open' });
  shadow.adoptedStyleSheets = [baseSheet(doc), theme.sheet, theme.settingsSheet];
  const root = doc.createElement('div');
  root.className = theme.template.firstElementChild!.className;
  root.setAttribute('m-page-toolbar', compact ? 'compact' : '');
  root.toggleAttribute('m-instant-highlights', instant);
  root.style.cssText = 'position:absolute;inset:0;width:auto;height:auto;margin:0;padding:0;border:0;background:none';
  if (space.color && checkCssValue(space.color)) {
    root.style.setProperty('--space', space.color);
    root.style.setProperty('--space-color', space.color);
  }
  if (appearance) {
    root.setAttribute('m-background', '');
    root.setAttribute('m-appearance', appearance);
    for (const [name, value] of Object.entries(palette ?? {})) root.style.setProperty(name, value);
  }
  root.append(bar);
  shadow.append(root);
  return slot;
}

type ToolIcon = keyof typeof toolGlyphs;
// Existing themes keep their own line work. A mark only used by the
// compact panel does not need a second drawing here.
const paths: Partial<Record<ToolIcon, string>> = {
  sidebar: 'M4 4h16v16H4z M10 4v16',
  back: 'M20 12H4m7-7-7 7 7 7',
  forward: 'M4 12h16m-7-7 7 7-7 7',
  reload: 'M20 12a8 8 0 1 1-2-5.3L20 9m0-6v6h-6',
  controls: 'M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5ZM7 9h5m3 0h2M7 15h2m3 0h5M12 9a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M9 15a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
  add: 'M12 5v14M5 12h14',
  markdown: 'M3 6h18v12H3zM6 15V9l3 4 3-4v6m5-6v6m-2-2 2 2 2-2',
  easel: 'M2 15 12 5c3-3 6-1 4 2L8 17c-2 3 0 5 3 2l6-6c3-3 5-1 3 2l-2 3q-3 5 4 2',
  boost: 'M3 18L15 6L18 9L6 21Z M12 9L15 12M5 3V9M2 6H8M18 16V20M16 18H20',
  copy: 'M10 7l2.5-2.5a5 5 0 0 1 7 7L17 14a5 5 0 0 1-7 0M14 17l-2.5 2.5a5 5 0 0 1-7-7L7 10a5 5 0 0 1 7 0',
  warning: 'M12 3 2 21h20ZM12 9v5m0 3v.3',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM8.5 13a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0',
  extensions: 'M4 5h5a3 3 0 1 1 6 0h4v5a3 3 0 1 1 0 6v4h-5a3 3 0 1 0-6 0H4v-5a3 3 0 1 0 0-6z',
  developer: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  inspector: 'M10 17a7 7 0 1 0 0-14 7 7 0 1 0 0 14m5-2 6 6',
  console: 'M3 4h18v16H3zM7 9l3 3-3 3m6 0h4',
  permissions: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  pin: 'M8 4h8l-1 7 4 4H5l4-4zM12 15v6',
  top: 'M3 4h18v16H3zM3 10h18',
};

type Pin = { id: string, name: string, profile?: string };
function validPin(p: any): p is Pin {
  return typeof p?.id === 'string' && p.id.length > 0 && p.id.length <= 200 && typeof p.name === 'string' && !!p.name && p.name.length <= 96;
}

export function installToolbar(rt: Rt) {
  if (!rt.host.appWindow || rt.host.platform.os !== 'mac') return {};
  const { view, doc, host } = rt;
  let bar: HTMLElement | null = null, panel: HTMLElement | null = null, anchor: HTMLElement | null = null;
  let slot: HTMLElement | null = null;
  let tintTab: { id: number, url: string, loading: boolean } | null = null;
  function paintTint() {
    if (!bar || slot?.inert || !tintTab) return;
    const color = host.toolbarTints?.get(tintTab.id, tintTab.url, tintTab.loading);
    bar.style.setProperty('--m-tab-color', color ?? '');
    bar.style.setProperty('--m-tab-ink', color ? toolbarInk(color) : '');
  }
  const offTint = host.toolbarTints?.onChange((id, url) => {
    if (id === tintTab?.id && url === tintTab.url) paintTint();
  });
  let previous: unknown[] = [], generation = 0;
  // State pushes often repeat the same values in new arrays. Skip rebuilding controls, parsing
  // addresses or serializing the user's site list during gestures and unrelated tab updates.
  const same = (a: unknown, b: unknown) => a === b || (Array.isArray(a) && Array.isArray(b)
    && a.length === b.length && a.every((v, i) => v === b[i]));
  let pending = false;

  function close() {
    if (!panel) return;
    panel.remove();
    panel = null;
    anchor?.setAttribute('aria-expanded', 'false');
    anchor = null;
    rt.panelChanged();
  }
  rt.listen(rt.container, 'pointerdown', (e: PointerEvent) => {
    if (panel && !panel.contains(e.target as Node) && (!anchor || !e.composedPath().includes(anchor))) close();
  }, true);
  rt.listen(rt.win, 'blur', close);
  rt.listen(rt.win, 'resize', close);
  rt.listen(rt.container, 'keydown', (e: KeyboardEvent) => {
    if (!panel) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      anchor?.focus({ preventScroll: true });
      close();
    } else if (['ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) {
      e.preventDefault();
      const buttons = [...panel.querySelectorAll<HTMLButtonElement>('button:enabled:not([hidden])')];
      const at = buttons.indexOf(rt.container.activeElement as HTMLButtonElement);
      const step = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1;
      buttons[(at + step + buttons.length) % buttons.length]?.focus();
    }
  }, true);

  function webPage(vm: ViewModel) {
    return vm.tab && !vm.localAddress && !vm.window.pageOutside && /^https?:\/\//i.test(vm.tab.url)
      && (host.pageState === 'shown' || host.pageState === 'loading');
  }

  function wantsBar(vm: ViewModel) {
    if (vm.window.pageOutside) return false;
    const settings = rt.state?.settings;
    if (settings?.pageToolbar) return true;
    if (!Array.isArray(settings?.developerSites) || !settings.developerSites.length || !vm.tab || !webPage(vm)) return false;
    try { return settings.developerSites.includes(new URL(vm.tab.url).hostname); } catch { return false; }
  }

  function hold() {
    if (!slot || slot.inert) return;
    close();
    generation++;
    slot.inert = true;
  }

  function beforeLayout(vm: ViewModel, next?: Destination) {
    const page = view.pageEl, root = view.rootElement();
    if (!page || !root) return;
    if (vm.menu || vm.prompt || vm.palette.open || vm.picker || vm.preview || vm.editor) close();
    const tab = vm.tab, settings = rt.state?.settings;
    const web = tab && webPage(vm);
    const loading = host.pageState === 'loading' || !!tab?.loading;
    const compact = (next?.theme.id ?? rt.themeInfo.id) === 'arcadia';
    const shown = next?.space ?? vm.space;
    const space = rt.state?.spaces?.[shown.index];
    const profile = space?.profile || host.platform.features?.profileNames?.fallback?.safari || '';
    const persistent = settings?.pageToolbar === true && !vm.window.pageOutside;
    // Only yield the top edge for a single native document whose own
    // controls remain pinned there. Use the normal page measurement and
    // hit routing for both positions, including live sidebar resizing.
    const below = persistent && host.pinnedTitle && host.pageState === 'shown' && vm.localAddress.startsWith('app://');
    const localTitle = vm.localAddress || tab?.host || host.pageOpening || 'New Tab';
    const key = web ? [compact, tab.id, tab.url, profile, shown.color, vm.window.side, vm.window.pinnedOpen, host.pageState, host.systemDark,
      settings?.pageToolbar, settings?.developerSites, settings?.toolbarPins] : persistent
      ? ['local', compact, below, vm.window.side, vm.window.pinnedOpen, host.systemDark, vm.localAddress, localTitle] : [];
    if (next) key.push(next.theme, shown.id, shown.color, next.appearance, next.palette?.['--m-bg'], next.palette?.['--m-fg'], settings?.instantHighlights);
    if (!slot?.inert && key.length === previous.length && key.every((v, i) => same(v, previous[i])) && (!bar || bar.isConnected)) {
      if (tintTab && tintTab.loading !== loading) { tintTab.loading = loading; paintTint(); }
      return;
    }
    // Switching edges leaves the content size unchanged, so ResizeObserver
    // alone cannot report the new top and bottom insets.
    if (!!below !== !!slot?.hasAttribute('m-below')) view.scheduleLayout();
    previous = key;
    close();
    slot?.remove();
    slot = null;
    bar = null;
    tintTab = null;
    const token = ++generation;
    root.removeAttribute('m-page-toolbar');
    root.removeAttribute('m-site-tools');
    if (!web && !persistent) return;

    const iconOnly = (icon: ToolIcon) => {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = doc.createElementNS(ns, 'svg'), path = doc.createElementNS(ns, 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      const outline = !compact && paths[icon];
      if (outline) path.setAttribute('d', outline);
      else drawGlyph(path, toolGlyphs[icon]);
      svg.append(path);
      return svg;
    };
    const help = (el: HTMLElement, label: string) => {
      if (next) el.title = label;
      else view.help(el, label);
    };
    const button = (label: string, icon: ToolIcon | null, run: (el: HTMLButtonElement) => void, text = '') => {
      const el = doc.createElement('button');
      el.type = 'button';
      help(el, label);
      el.setAttribute('aria-label', label);
      if (icon) {
        el.append(iconOnly(icon));
        el.dataset.tool = icon;
      }
      if (text) {
        const span = doc.createElement('span');
        span.textContent = text;
        el.append(span);
      }
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.isTrusted && el.isConnected && !rt.destroyed) run(el);
      });
      return el;
    };

    const showBar = (dev: boolean, leading: HTMLElement[], middle: HTMLElement[], trailing: HTMLElement[]) => {
      root.setAttribute('m-page-toolbar', compact && !dev ? 'compact' : '');
      bar = doc.createElement('m-page-toolbar');
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', 'Page toolbar');
      if (dev) {
        bar.setAttribute('m-developer', '');
        if (compact) bar.style.setProperty('--m-space-ink', toolbarInk((next?.space ?? vm.space).color));
      } else {
        if (typeof host.systemDark === 'boolean') bar.setAttribute('m-system', host.systemDark ? 'dark' : 'light');
        paintTint();
      }
      // Keep the theme's pin control in its header, including while the sidebar
      // is tucked away. Themes without one still get a way to pin the sidebar.
      const toggle = root.querySelector('.margin-sidebar .top .keep-open, .sidebar .toolbar .side-toggle, .sidebar .toolbar .sidebar-toggle, .m-toolbar-toggle');
      if (!next && (!toggle || view.actionOf(toggle)?.name !== 'sidebar.toggle')) {
        const side = button('Toggle sidebar', 'sidebar', () => rt.dispatch('sidebar.toggle', undefined, 'behavior'));
        side.setAttribute('aria-pressed', String(vm.window.pinnedOpen));
        if (vm.window.side === 'left') leading.unshift(side);
        else trailing.push(side);
      }
      if (compact && !dev) {
        // Reserve the larger wing on both sides so pins never shift the domain.
        bar.style.setProperty('--m-tool-slots', String(Math.max(leading.length, trailing.length)));
        for (const group of [leading, middle, trailing]) {
          const row = doc.createElement('div');
          row.append(...group);
          bar.append(row);
        }
      } else bar.append(...leading, ...middle, ...trailing);
      slot = next ? inDestination(bar, next, compact && !dev, settings?.instantHighlights === true) : bar;
      if (below) slot.setAttribute('m-below', '');
      page.append(slot);
    };

    const dispatch = (name: string, arg?: number | string) => { close(); rt.dispatch(name, arg, 'behavior'); };
    let url: URL | null = null;
    if (web && tab) {
      try { url = new URL(tab.url); } catch { /* Show the generic search action. */ }
    }
    if (!url || !tab) {
      if (!persistent) return;
      // A launcher can still have the previous tab in the host snapshot.
      // Open searches in a new tab, keeping the app or Settings in place.
      const label = button('Search or enter address', null, () => dispatch(vm.localAddress ? 'palette.open' : 'tab.new'), localTitle);
      label.className = 'm-tool-url m-tool-title';
      label.dir = 'ltr';
      help(label, localTitle + ' — Search or enter address');
      const middle = vm.localAddress ? [button('Copy URL', 'copy', () => dispatch('tab.copyUrl')), label] : [label];
      showBar(false, [], middle, []);
      return;
    }
    url.username = url.password = '';
    const { id: tabId, url: currentUrl } = tab;
    const site = url.hostname;
    const sites = Array.isArray(settings?.developerSites) ? settings.developerSites : [];
    const dev = sites.includes(site);
    const above = settings?.pageToolbar === true || dev;
    const saved = Array.isArray(settings?.toolbarPins) ? settings.toolbarPins : [];
    const pins: Pin[] = [];
    const others: string[] = [];
    for (const entry of saved) {
      try {
        const p = JSON.parse(entry);
        if (validPin(p) && p.profile === profile) pins.push(p);
        else if (validPin(p)) others.push(entry);
      } catch { /* Ignore a damaged preference. */ }
    }
    const save = (patch: Record<string, unknown>) => { close(); void rt.send('updateSettings', { patch }); };
    const toggleDev = () => {
      if (!dev && sites.length >= 500) return rt.showToast('Turn off Developer Mode for another site first.');
      save({ developerSites: dev ? sites.filter((s) => s !== site) : [...sites, site] });
    };
    const togglePin = (p: Pin) => {
      const next = pins.some((x) => x.id === p.id) ? pins.filter((x) => x.id !== p.id) : [...pins, p];
      const toolbarPins = [...others, ...next.map(({ name, id }) => JSON.stringify({ profile, name, id }))];
      if (toolbarPins.length > 500 || toolbarPins.some((s) => s.length > 500)) return rt.showToast('This extension can’t be pinned.');
      save({ toolbarPins });
    };
    async function native(action: string, id?: string) {
      if (pending || token !== generation || host.pageState !== 'shown') return false;
      pending = true;
      try {
        return await rt.send('pageTool', { action, tabId, url: currentUrl, ...(id ? { id } : {}) });
      } catch { return false; } finally { pending = false; }
    }
    async function perform(action: string, id?: string) {
      // Send first so the host can hand focus to the native window before
      // closing this panel would normally raise the page underneath it.
      const request = native(action, id);
      close();
      const ok = await request;
      if (rt.destroyed || token !== generation) return;
      if (ok === true) {
        if (action === 'screenshot') rt.showToast('Screenshot copied');
        if (action === 'settings') rt.showToast('Choose Extensions in Safari Settings');
      } else rt.showToast(({
        inspector: 'Enable web developer features in Safari Settings › Advanced.',
        console: 'Enable web developer features in Safari Settings › Advanced.',
        permissions: 'Use Safari Settings › Websites to manage permissions.',
        settings: 'Open Safari Settings › Extensions to manage extensions.',
        extension: 'This button is unavailable in Safari’s current toolbar.',
        screenshot: 'Couldn’t copy a screenshot of this tab.',
      } as Record<string, string>)[action] ?? 'Unavailable on this page', 4000);
    }
    const pinButton = (pin: Pin) => button(pin.name, null, () => void perform('extension', pin.id), Array.from(pin.name)[0]?.toUpperCase());
    const camera = () => void perform('screenshot');
    const copy = () => dispatch('tab.copyUrl');
    const navigation = () => (['back', 'forward', 'reload'] as const).map(name =>
      button(name[0].toUpperCase() + name.slice(1), name, () => dispatch('nav.' + name)));
    const placeholder = (label: string, icon: ToolIcon) => {
      const b = button(label, icon, () => {});
      b.disabled = true;
      help(b, label + ' is not available yet');
      b.setAttribute('aria-description', 'Unavailable');
      return b;
    };
    const tools = (where: HTMLElement, extensions = false) => {
      const again = anchor === where;
      close();
      if (again) return;
      const popup = doc.createElement('m-site-panel');
      panel = popup;
      anchor = where;
      where.setAttribute('aria-expanded', 'true');
      popup.setAttribute('role', 'dialog');
      popup.setAttribute('aria-label', extensions ? 'Extensions' : 'Site controls');
      function heading(label: string, link?: string, run?: () => void) {
        const h = doc.createElement('strong');
        h.textContent = label;
        if (link && run) h.append(button(link + ' ' + label, null, run, link));
        popup.append(h);
      }
      function row(label: string, icon: ToolIcon, run: (el: HTMLButtonElement) => void) {
        const b = button(label, icon, run, label);
        popup.append(b);
        return b;
      }
      // Keep commands available when a narrow toolbar hides its shortcuts.
      const visible = (selector: string) => !!bar?.querySelector<HTMLElement>(selector)?.offsetWidth;
      if (compact && !extensions) {
        popup.className = 'site-card';
        const actions = doc.createElement('section');
        actions.className = 'site-actions';
        const cameraHere = !visible('[data-tool=camera]');
        actions.append(
          placeholder('Share', 'share'),
          button('Site Boosts', 'boost', () => dispatch('boost.open')),
          cameraHere ? button('Copy screenshot', 'camera', camera) : button('Copy URL', 'copy', copy),
          placeholder('Capture Text', 'scan'),
        );
        popup.append(actions);
        if (dev) {
          const nav = doc.createElement('section');
          nav.className = 'site-actions';
          nav.append(...navigation());
          popup.append(nav);
        }

        // Saved, profile-scoped pins appear immediately. Only the management
        // view asks the browser to enumerate its toolbar.
        const manager = () => { close(); tools(where, true); };
        heading('Extensions', 'Manage', manager);
        const tiles = doc.createElement('section');
        tiles.className = 'site-tiles';
        for (const p of pins.slice(0, 7)) {
          const tile = pinButton(p);
          tile.className = 'site-pin';
          const cell = doc.createElement('div');
          const pin = button('Unpin ' + p.name, 'pin', () => togglePin(p));
          pin.setAttribute('aria-pressed', 'true');
          cell.append(tile, pin);
          tiles.append(cell);
        }
        const manage = button('Extensions…', 'add', manager, pins.length ? '' : 'Manage Extensions');
        if (!pins.length) manage.className = 'site-manage';
        tiles.append(manage);
        popup.append(tiles);
        heading('Settings', 'More', () => void perform('permissions'));
        function setting(label: string, icon: ToolIcon, title: string, detail: string, run: () => void) {
          const b = button(label, icon, run, title);
          b.className = 'site-setting';
          const line = doc.createElement('small');
          line.textContent = detail;
          b.querySelector('span')!.append(line);
          b.setAttribute('aria-description', detail);
          popup.append(b);
          return b;
        }
        setting('Site permissions in Safari', 'permissions', 'Notifications', 'Manage in Safari', () => void perform('permissions'));
        setting('Developer Mode', 'developer', 'Developer Mode', dev ? 'On' : 'Off', toggleDev).setAttribute('aria-pressed', String(dev));
        const auto = setting('Automatic Picture-In-Picture', 'permissions', 'Automatic Picture-In-Picture', 'Unavailable', () => {});
        auto.disabled = true;
        if (dev && !visible('[data-tool=inspector]')) {
          row('Web Inspector', 'inspector', () => void perform('inspector'));
          row('JavaScript Console', 'console', () => void perform('console'));
        }
        const footer = doc.createElement('footer');
        const secure = url.protocol === 'https:';
        const status = doc.createElement('div');
        status.className = 'site-host';
        help(status, url.origin);
        status.append(iconOnly(secure ? 'lock' : 'warning'));
        const hostLabel = doc.createElement('span');
        hostLabel.dir = 'ltr';
        hostLabel.textContent = secure ? 'HTTPS' : 'HTTP · ' + url.host;
        hostLabel.setAttribute('aria-label', url.origin);
        status.append(hostLabel);
        const more = button('More site actions', 'more', () => {
          const open = more.getAttribute('aria-expanded') !== 'true';
          more.setAttribute('aria-expanded', String(open));
          const label = open ? 'Fewer site actions' : 'More site actions';
          help(more, label);
          origin.hidden = !open;
          for (const item of additional) item.hidden = !open;
          place();
          if (open) additional[0]?.focus();
          else more.focus({ preventScroll: true });
          rt.panelChanged();
        });
        more.setAttribute('aria-expanded', 'false');
        footer.append(status, more);
        const origin = doc.createElement('small');
        origin.className = 'site-origin';
        origin.dir = 'ltr';
        origin.textContent = url.origin;
        origin.hidden = true;
        popup.append(footer, origin);
        if (cameraHere) row('Copy URL', 'copy', copy);
        row('Copy Markdown link', 'markdown', () => dispatch('tab.markdown', tabId));
        row('New Easel from Tab', 'easel', () => dispatch('tab.easel', tabId));
        row('Manage Extensions…', 'add', manager);
        row('Site Permissions…', 'permissions', () => void perform('permissions'));
        if (!dev) row('Show toolbar above page', 'top', () => save({ pageToolbar: !above })).setAttribute('aria-pressed', String(above));
        const additional = [...popup.querySelectorAll<HTMLButtonElement>('footer ~ button')];
        for (const item of additional) item.hidden = true;
      } else if (!extensions) {
        heading(url.host);
        const more = () => popup.append(doc.createElement('hr'));
        row('Site Boosts', 'boost', () => dispatch('boost.open'));
        row('Site permissions in Safari', 'permissions', () => void perform('permissions'));
        row('Developer Mode', 'developer', toggleDev).setAttribute('aria-pressed', String(dev));
        if (dev && !visible('[data-tool=inspector]')) {
          row('Web Inspector', 'inspector', () => void perform('inspector'));
          row('JavaScript Console', 'console', () => void perform('console'));
        }
        if (!visible('[data-tool=camera]')) {
          more();
          row('Copy URL', 'copy', copy);
          row('Copy screenshot', 'camera', camera);
        }
        if (!visible('[data-tool=extensions]')) row('Extensions…', 'extensions', () => { close(); tools(where, true); });
        if (!dev) {
          more();
          row('Show toolbar above page', 'top', () => save({ pageToolbar: !above })).setAttribute('aria-pressed', String(above));
        }
      } else {
        heading('Safari extensions');
        row('Safari Settings…', 'extensions', () => void perform('settings'));
        const list = doc.createElement('div');
        popup.append(list);
        function show(items: Pin[] | null) {
          list.replaceChildren();
          const all = [...pins, ...(items ?? []).filter((p) => !pins.some((x) => x.id === p.id))];
          for (const p of all) {
            const line = doc.createElement('div');
            const pinned = pins.some((x) => x.id === p.id);
            const open = button(p.name, null, () => void perform('extension', p.id), p.name);
            open.disabled = !items?.some((x) => x.id === p.id);
            const pin = button((pinned ? 'Unpin ' : 'Pin ') + p.name, 'pin', () => togglePin(p));
            pin.setAttribute('aria-pressed', String(pinned));
            line.append(open, pin);
            list.append(line);
          }
          const note = doc.createElement('small');
          note.textContent = items == null ? 'Checking Safari’s toolbar…' : items.length
            ? 'Pin a button to this profile’s toolbar.' : 'No extension buttons available. Check Safari Settings › Extensions and Safari’s toolbar.';
          list.append(note);
        }
        show(null);
        void native('extensions').then((result) => {
          if (panel !== popup || token !== generation) return;
          show(Array.isArray(result) ? result.filter(validPin) : []);
          place();
          rt.panelChanged();
        });
      }
      root.append(popup);
      function place() {
        const rect = where.getBoundingClientRect();
        const k = rt.scale?.() || 1;
        const width = rt.win.innerWidth * k, height = rt.win.innerHeight * k;
        const pill = where.closest('.address-bar');
        const center = (rect.left + rect.width / 2) * k;
        const bounds = compact ? where.closest('m-page-toolbar')?.getBoundingClientRect() : null;
        const from = bounds ? Math.min(bounds.right * k, center + 54) - popup.offsetWidth
          : (compact ? pill?.getBoundingClientRect().left ?? rect.left : rect.left) * k;
        const left = Math.max(6, Math.min(from, width - popup.offsetWidth - 6));
        // Keep the anchor in place as extra commands or a long list of
        // extensions appear. In short windows the list scrolls instead.
        if (compact) {
          const below = Math.floor(height - rect.bottom * k - 18);
          popup.style.maxHeight = below >= 180 ? below + 'px' : '';
        }
        const top = Math.max(6, Math.min(rect.bottom * k + (compact ? 12 : 5), height - popup.offsetHeight - 6));
        popup.style.left = Math.round(left) + 'px';
        popup.style.top = Math.round(top) + 'px';
        popup.style.setProperty('--tip', Math.round(center - left) + 'px');
        popup.toggleAttribute('m-pointed', compact && top >= rect.bottom * k + 9 && popup.scrollHeight <= popup.clientHeight);
      }
      place();
      popup.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true });
      rt.panelChanged();
    };

    const siteButton = button('Site controls', 'controls', (b) => tools(b));
    siteButton.setAttribute('aria-haspopup', 'dialog');
    siteButton.setAttribute('aria-expanded', 'false');
    if (!above) {
      const address = root.querySelector('.address, .m-toolbar-address');
      if (!address || view.actionAt(address)?.name !== 'palette.open') return;
      let wrapper = address.closest('.address-bar, m-site-row');
      if (!wrapper) {
        wrapper = doc.createElement('m-site-row');
        address.before(wrapper);
        wrapper.append(address);
      }
      root.setAttribute('m-site-tools', '');
      bar = doc.createElement('m-site-tools');
      for (const pin of pins.slice(0, 2)) bar.append(pinButton(pin));
      bar.append(siteButton);
      slot = bar;
      wrapper.append(slot);
      return;
    }
    const scheme = compact && dev ? (url.protocol === 'https:' ? 'lock' : 'warning') : null;
    const display = compact && !dev ? url.host : url.href;
    // Only shorten a leading host label. Keep domains like www.com intact.
    const label = !dev && /^www\.[^.]+\.[^.]/.test(url.hostname) ? display.replace('www.', '') : display;
    const address = button('Search or enter address', scheme, () => dispatch('palette.open'), label);
    help(address, url.href);
    address.dir = 'ltr';
    address.className = 'm-tool-url';
    const link = button('Copy URL', 'copy', copy);
    const pinned = pins.slice(0, 4).map(pinButton);
    if (!dev) tintTab = { id: tabId, url: currentUrl, loading };
    if (compact && !dev) return showBar(false, navigation(), [link, address], [...pinned, siteButton]);
    const actions = [link];
    if (dev) actions.push(button('Web Inspector', 'inspector', () => void perform('inspector')));
    const screenshot = button('Copy screenshot', 'camera', camera);
    if (compact) actions.push(screenshot);
    if (dev) actions.push(button('JavaScript Console', 'console', () => void perform('console')));
    if (compact && dev) actions.push(placeholder('Network Inspector', 'network'), placeholder('Inspect Element', 'element'));
    if (!compact) actions.push(screenshot);
    const extensions = button('Extensions', 'extensions', (b) => tools(b, true));
    extensions.setAttribute('aria-haspopup', 'dialog');
    extensions.setAttribute('aria-expanded', 'false');
    if (compact) actions.push(extensions, ...pinned, siteButton);
    else actions.push(...pinned, extensions);
    showBar(dev, compact ? [] : [...navigation(), siteButton], [address], actions);
  }
  return { beforeLayout, wantsBar, hold, close, busy: () => !!panel, destroy() { offTint?.(); close(); } };
}

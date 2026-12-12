// The app's own controls. The page content box (including split panes) starts below the bar.
// A theme can style the bar, but cannot dispatch a screenshot or a Safari command by name.
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';

const paths = {
  sidebar: 'M4 4h16v16H4z M10 4v16',
  back: 'M20 12H4m7-7-7 7 7 7',
  forward: 'M4 12h16m-7-7 7 7-7 7',
  reload: 'M20 12a8 8 0 1 1-2-5.3L20 9m0-6v6h-6',
  controls: 'M3 7h4m4 0h10M3 17h10m4 0h4 M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  boost: 'M3 18L15 6L18 9L6 21Z M12 9L15 12M5 3V9M2 6H8M18 16V20M16 18H20',
  copy: 'M9 9h11v12H9zM5 15H3V3h11v2',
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
    if (panel && !panel.contains(e.target as Node) && !anchor?.contains(e.target as Node)) close();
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
      const buttons = [...panel.querySelectorAll('button:enabled')] as HTMLButtonElement[];
      const at = buttons.indexOf(rt.container.activeElement as HTMLButtonElement);
      const step = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1;
      buttons[(at + step + buttons.length) % buttons.length]?.focus();
    }
  }, true);

  function button(label: string, icon: keyof typeof paths | null, run: (el: HTMLButtonElement) => void, text = '') {
    const el = doc.createElement('button');
    el.type = 'button';
    el.title = label;
    el.setAttribute('aria-label', label);
    if (icon) {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = doc.createElementNS(ns, 'svg'), path = doc.createElementNS(ns, 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      path.setAttribute('d', paths[icon]);
      svg.append(path);
      el.append(svg);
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
  }

  function afterRender(vm: ViewModel) {
    const page = view.pageEl, root = view.rootElement();
    if (!page || !root) return;
    if (vm.menu || vm.prompt || vm.palette.open || vm.picker || vm.preview || vm.editor) close();
    const tab = vm.tab, settings = rt.state?.settings;
    const web = tab && !vm.launcher && !vm.window.pageOutside && !vm.newSpace && !tab.isApp && /^https?:\/\//i.test(tab.url)
      && (host.pageState === 'shown' || host.pageState === 'loading');
    const space = rt.state?.spaces?.[vm.space.index];
    const profile = space?.profile || (host.platform as any).features?.profileNames?.fallback?.safari || '';
    const key = web ? [tab.id, tab.url, profile, vm.window.side, vm.window.pinnedOpen, host.pageState,
      settings?.pageToolbar, settings?.developerSites, settings?.toolbarPins] : [];
    if (key.length === previous.length && key.every((v, i) => same(v, previous[i])) && (!bar || bar.isConnected)) return;
    previous = key;
    close();
    bar?.remove();
    bar = null;
    const token = ++generation;
    root.removeAttribute('m-page-toolbar');
    root.removeAttribute('m-site-tools');
    if (!web || !tab) return;
    let url: URL;
    try { url = new URL(tab.url); } catch { return; }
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
    const dispatch = (name: string) => { close(); rt.dispatch(name, undefined, 'behavior'); };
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
      close();
      const ok = await native(action, id);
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
      const heading = (label: string) => {
        const h = doc.createElement('strong');
        h.textContent = label;
        popup.append(h);
      };
      function row(label: string, icon: keyof typeof paths, run: (el: HTMLButtonElement) => void) {
        const b = button(label, icon, run, label);
        popup.append(b);
        return b;
      }
      if (!extensions) {
        heading(url.host);
        const compact = rt.themeInfo.id === 'arcadia';
        // Keep commands available when a narrow toolbar hides its shortcuts.
        const visible = (selector: string) => !!bar?.querySelector<HTMLElement>(selector)?.offsetWidth;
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
          if (!compact || above || pins.length) row('Copy URL', 'copy', copy);
          row('Copy screenshot', 'camera', camera);
        }
        if (!visible('[data-tool=extensions]')) row('Extensions…', 'extensions', () => { close(); tools(where, true); });
        if (!dev && !compact) {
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
          if (panel === popup && token === generation) show(Array.isArray(result) ? result.filter(validPin) : []);
        });
      }
      root.append(popup);
      const rect = where.getBoundingClientRect();
      const pill = where.closest('.address-bar');
      const left = pill && rt.themeInfo.id === 'arcadia' ? pill.getBoundingClientRect().left : rect.left;
      popup.style.left = Math.max(6, Math.min(left, rt.win.innerWidth - popup.offsetWidth - 6)) + 'px';
      popup.style.top = Math.max(6, Math.min(rect.bottom + 5, rt.win.innerHeight - popup.offsetHeight - 6)) + 'px';
      popup.querySelector('button')?.focus({ preventScroll: true });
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
      wrapper.append(bar);
      return;
    }
    root.setAttribute('m-page-toolbar', '');
    bar = doc.createElement('m-page-toolbar');
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Page toolbar');
    const side = button('Toggle sidebar', 'sidebar', () => dispatch('sidebar.toggle'));
    side.setAttribute('aria-pressed', String(vm.window.pinnedOpen));
    if (vm.window.side === 'left') bar.append(side);
    for (const name of ['back', 'forward', 'reload'] as const) {
      bar.append(button(name[0].toUpperCase() + name.slice(1), name, () => dispatch('nav.' + name)));
    }
    const address = button('Search or enter address', null, () => dispatch('palette.open'), url.href);
    address.title = url.href;
    address.dir = 'ltr';
    address.className = 'm-tool-url';
    bar.append(siteButton, address, button('Copy URL', 'copy', copy));
    if (dev) {
      bar.setAttribute('m-developer', '');
      bar.append(button('Web Inspector', 'inspector', () => void perform('inspector')),
        button('JavaScript Console', 'console', () => void perform('console')));
    }
    bar.append(button('Copy screenshot', 'camera', camera));
    for (const pin of pins.slice(0, 4)) bar.append(pinButton(pin));
    const extensions = button('Extensions', 'extensions', (b) => tools(b, true));
    extensions.setAttribute('aria-haspopup', 'dialog');
    extensions.setAttribute('aria-expanded', 'false');
    bar.append(extensions);
    if (vm.window.side === 'right') bar.append(side);
    page.append(bar);
  }
  return { afterRender, close, busy: () => !!panel, destroy: close };
}

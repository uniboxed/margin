// The launcher's Settings form (ui/settings-form.ts): Margin's own inputs in
// the theme's `settings` part. A theme writes `<input m-input="setting-
// number">`, `setting-toggle`, `setting-shortcut`, `<select m-input=
// "setting-choice">` and `<textarea m-input="setting-list">` inside an
// `<m-for>` over `settingsForm.fields`; Margin keeps each in step with its
// field (value, checked, options, bounds, disabled, placeholder) and saves
// a change through the field's own rule, never the theme's. A shortcut
// field pressed (or Return on it) records the next key combination (Escape
// cancels; what's wrong with one is said under the field), and Margin's own
// shortcuts wait meanwhile: here (`ui.recording`) and the app's
// (`keys.recording`). The page's search field is `settings-search`.
import { changesOf, resetPatch } from '../settings/changes.ts';
import { rowById, SHORTCUT_NAMES } from '../settings/table.ts';
import { browserList, browserState } from '../browsers/needs.ts';
import { pickTransition } from '../space-transitions.ts';
import { spaceThemesOn } from '../space-theme.ts';
import { themeActs } from '../theme-store/acts.ts';
import type { Rt } from '../runtime.ts';
import { PRIVATE_LOOK } from '../private-window.ts';
import { macKeysFor, type SettingsField, saveField, saveThemeField, runField, undoOf, browserFixOf, browserStepsOf, sitesSaid, shortcutWrong, moveShortcut, wokeText, forgotText, clearHistoryPrompt, BROWSER_CHOICE, SHORTCUT_FIELDS } from '../settings-form.ts';
import { builtNews, updateWords, updatesOf } from '../updates.ts';
import { SMART_PARTS } from '../settings/facts.ts';
import { smartState, briefRequest, forgetKeyPrompt, isBriefField, BRIEF_CHOOSE, BRIEF_FORGET, BRIEF_TEST, BRIEF_TAB, sourceButton } from '../brief-settings.ts';
import * as shortcuts from '../../../../extension/shared/shortcuts.ts';
import { isAppKey } from '../../../../extension/shared/app-keys.ts';

const NAMES: Set<string | undefined> = new Set(['setting-number', 'setting-toggle', 'setting-choice', 'setting-list', 'setting-shortcut', 'setting-color']); // (asked of any element's)
// A colour well shows #rrggbb only: a theme's other colours show as their nearest it can.
const wellColor = (v: string) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : /^#[0-9a-f]{3}$/i.test(v) ? `#${[...v.slice(1)].map((c) => c + c).join('')}`.toLowerCase() : '#000000');

type SettingsHost = Pick<Rt, 'view' | 'container' | 'doc' | 'host' | 'listen' | 'ui' | 'state' | 'setUi' | 'dispatch' | 'themeInfo' | 'toolbarShown'> & {
  readonly behaviors?: Rt['behaviors'], // (none while another space's theme slides in: ui/settings-switch.ts)
  readonly vm: { space: { id: string }, launcher?: { settingsPage?: boolean, brief?: unknown } | null, settingsForm: NonNullable<Rt['vm']>['settingsForm'], settingsTab?: NonNullable<Rt['vm']>['settingsTab'] } | null,
};

export function installSettings(rt: SettingsHost, focusFirst = true) {
  const { view, container, doc } = rt;
  // (`el`: an event's target, or an element: one of Margin's inputs if the view knows it.)
  const nameOf = (el: EventTarget | null) => view.inputs.get(el as Element);
  const isSetting = (el: Element | null) => !!el && NAMES.has(nameOf(el));
  // The field as the form has it now (not what the theme's scope says).
  const fieldOf = (el: EventTarget | null) => {
    const id = view.subjectOf(el as Element)?.id;
    return rt.vm?.settingsForm?.fields.find((f) => f.id === id) ?? null;
  };
  const macKeys = () => macKeysFor(rt.host.platform?.os); // (⌘ or Ctrl)
  const focused = () => (container as any).activeElement ?? doc.activeElement;
  let gone = false; // (as it goes, nothing is said any more: there's no page to say it on)
  const status = (key: string, text: string | null, error = false) => { if (!gone) rt.setUi({ settingsStatus: { ...(rt.ui.settingsStatus ?? {}), [key]: text == null ? undefined : { text, error } } }); };

  const filled = new WeakSet<Element>(); // the switches that have had their state once
  function sync() {
    const root = view.rootElement();
    if (!root || !rt.vm?.settingsForm) return;
    const search = searchField(), query = rt.vm.settingsTab?.query;
    if (search && query != null && search.value !== query && (focused() !== search || !query)) search.value = query;
    for (const el of root.querySelectorAll('[m-input^="setting-"]')) {
      if (!isSetting(el)) continue;
      const f = fieldOf(el);
      if (!f) continue;
      const input = (el as any);
      if (input.disabled !== f.disabled) input.disabled = f.disabled;
      // (Said as its name, then what it does, not as one long name: the row's label has both.)
      if (input.getAttribute('aria-label') !== f.label) input.setAttribute('aria-label', f.label);
      if ((input.getAttribute('aria-description') ?? '') !== f.note) input.setAttribute('aria-description', f.note);
      if (f.placeholder && input.placeholder !== f.placeholder) input.placeholder = f.placeholder;
      switch (nameOf(el)) {
        case 'setting-number':
          if (f.min != null) input.min = String(f.min);
          if (f.max != null) input.max = String(f.max);
          if (f.step) input.step = f.step;
          if (focused() !== el && input.value !== f.value) input.value = f.value;
          break;
        case 'setting-toggle':
          if (input.checked !== f.checked) {
            input.checked = f.checked;
            // (One just made is as it is from its first picture: taken out and put back, or a theme's switch, styled as off by
            // whatever measured the page before this, would go over to on as Settings opens.)
            if (!filled.has(el) && el.parentNode) { const place = doc.createComment(''); el.replaceWith(place); place.replaceWith(el); }
          }
          filled.add(el);
          break;
        case 'setting-choice': {
          const key = f.options.map((o) => `${o.id}=${o.label}${o.disabled ? ' -' : ''}`).join('\n');
          if (input.__options !== key) {
            input.__options = key;
            input.replaceChildren(...f.options.map((o) => Object.assign(doc.createElement('option'), { value: o.id, textContent: o.label, disabled: !!o.disabled })));
          }
          if (input.value !== f.value) input.value = f.value;
          break;
        }
        case 'setting-list':
          input.rows ||= 3;
          if (focused() !== el && input.value !== f.value) input.value = f.value;
          break;
        case 'setting-color':
          if (input.type !== 'color') input.type = 'color';
          if (focused() !== el && input.value !== wellColor(f.value)) input.value = wellColor(f.value);
          break;
        case 'setting-shortcut':
          input.readOnly = true;
          input.classList.toggle('m-recording', f.recording);
          { const shown = f.recording ? held : f.value; if (input.value !== shown) input.value = shown; }
          break;
        default: break;
      }
    }
  }

  // Typed and not saved yet: a field saves as it's left (its `change`), and one taken away with its page, by a key, a
  // swipe or another space's theme, is never left. Saved as it goes, then.
  let typed: { el: Element, field: SettingsField, value: string } | null = null;
  rt.listen(container, 'input', (e: Event) => {
    const el = e.target as HTMLInputElement, name = nameOf(el), f = name === 'setting-list' || name === 'setting-number' ? fieldOf(el) : null;
    if (f) typed = { el, field: f, value: el.value };
  });
  function keepTyped(left: boolean) {
    if (!typed || (!left && typed.el.isConnected && fieldOf(typed.el)?.id === typed.field.id)) return;
    const { field, value } = typed;
    typed = null;
    saveValue(field, value);
  }
  if (doc.defaultView) rt.listen(doc.defaultView, 'pagehide', () => keepTyped(true));

  function save(el: Element, value: string | boolean) {
    if (typed?.el === el) typed = null;
    return saveValue(fieldOf(el), value);
  }
  function saveValue(f: SettingsField | null, value: string | boolean) {
    const settings = rt.state?.settings;
    if (f?.id === 'spaceBrowser') {
      sync();
      return !!value && !f.disabled && f.options.some(o => o.id === value) && rt.dispatch('space.edit', value, 'behavior') !== false;
    }
    // Settings › Brief: a tier's AI chosen, Margin.app's to keep (it may ask for a model's name first: ShellBrief.swift).
    if (f?.id.startsWith(BRIEF_CHOOSE)) {
      const ask = briefRequest(f.id, String(value));
      const ok = !!ask && rt.host.perform?.(ask.name, ask.arg) === true;
      if (!ok) sync();
      return ok;
    }
    // Theme, with a space shown: that space's theme (each space has its own, 2026-11-20; ui/space-theme.ts), checked as
    // any action against the themes Margin has. Without one: the profile's, as before.
    const spaceId = rt.vm?.space?.id;
    if (f?.id === 'theme' && !f.fromTheme && spaceThemesOn((rt.host.platform as any)?.features) && typeof spaceId === 'string' && spaceId && rt.state?.spaces?.some((sp) => sp.id === spaceId)) {
      const ok = rt.dispatch('space.setTheme', { space: spaceId, theme: String(value) }, 'behavior') !== false;
      if (!ok) sync();
      return ok;
    }
    // Show toolbar: in the theme in front, at once, as the View menu's (ui/toolbar-shown.ts).
    if (f?.id === 'pageToolbar' && !f.fromTheme) {
      const ok = typeof value === 'boolean' && !f.disabled && (value === rt.toolbarShown() || rt.dispatch('toolbar.toggle', undefined, 'behavior') !== false);
      if (!ok) sync();
      return ok;
    }
    // The active theme's own settings (fields Margin made from its theme.json) save only updateThemeSettings for it.
    const request = f?.fromTheme ? saveThemeField(f, value, rt.themeInfo ?? null) : saveField(f, value, settings);
    if (!request) { sync(); return false; } // back to what's saved
    // (All of it was off, by the one switch this page doesn't draw: only the one turned on comes on, the others stay as they show.)
    if (f && Object.hasOwn(SMART_PARTS, f.id) && value === true && rt.host.platform?.features?.ask && request.type === 'updateSettings' && !smartState(rt.state?.settings).on) {
      Object.assign(request.payload.patch, Object.fromEntries(Object.keys(SMART_PARTS).map((id) => [id, id === f.id])), { smartIntelligence: true });
    }
    void Promise.resolve(rt.host.send(request.type, request.payload)).then(answer => {
      if (gone) return;
      if (answer?.ok === false) { sync(); status(f!.id, 'That wasn’t saved. Try again.', true); return; }
      if (f?.id === 'spaceTransition' && !doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        void rt.host.previewTransition?.(pickTransition(String(value), null));
      }
    }).catch(() => { sync(); status(f!.id, 'That wasn’t saved. Try again.', true); });
    // (The OS's own setting: the switch goes back to what it is until the app says what it asked.)
    if (f?.id === 'defaultBrowser') sync();
    // (What it still needs, or that it's done: ui/settings-form.ts, from what's so then. The one chosen has its steps shown.)
    if (f?.id === BROWSER_CHOICE) {
      const id = String(value).split(':')[0];
      const b = browserList((settings as any)?.browserSetup).find(b => b.id === id);
      sync();
      if (windowForm()) rt.setUi({ settingsMoveFrom: (settings as any)?.browserSetup?.chosen });
      if (!windowForm() || b && browserState(b) !== 'ready') {
        if (windowForm()) focusId = 'browserSteps:' + id;
        rt.setUi({ settingsCategory: 'browsing', settingsBrowser: id, settingsSearch: '', recording: null,
          settingsStatus: { ...(rt.ui.settingsStatus ?? {}), [BROWSER_CHOICE]: { text: '', browser: id } } });
      } else status(BROWSER_CHOICE, null);
    }
    if (f?.id === 'neverSleepSites') { const said = sitesSaid(String(value), settings); status(f.id, said?.text ?? null, said?.error); }
    // (Keep history turned off: nothing more is kept; what was is offered to clear, in Margin's prompt.)
    if (f?.id === 'keepHistory' && value === false && rt.host.clearHistory) rt.setUi({ prompt: clearHistoryPrompt(true) });
    return true;
  }

  rt.listen(container, 'change', (e: Event) => {
    const el = (e.target as any);
    if (!isSetting(el)) return;
    const name = nameOf(el);
    if (name === 'setting-shortcut') return;
    save(el, name === 'setting-toggle' ? !!el.checked : el.value);
  });
  // A shortcut field: pressed, or Return or Space on it, it records the next combination. (Reached with Tab it only has
  // the focus, so the keyboard goes on through the form.)
  let held = ''; // the modifiers down meanwhile, as it shows them
  const isShortcutField = (el: EventTarget | null) => nameOf(el) === 'setting-shortcut';
  function record(el: EventTarget | null) {
    const f = fieldOf(el);
    if (!f || f.recording) return;
    held = '';
    const said = { ...(rt.ui.settingsStatus ?? {}) };
    for (const id of Object.keys(said)) if (Object.hasOwn(SHORTCUT_FIELDS, id) || isAppKey(id)) delete said[id];
    rt.setUi({ recording: f.id, settingsConflict: null, settingsStatus: said });
  }
  function stop() {
    held = '';
    // (What was wrong with a combination goes with it.)
    const id = rt.ui.recording;
    if (id) rt.setUi({ recording: null, settingsStatus: { ...(rt.ui.settingsStatus ?? {}), [id]: undefined } });
  }
  function keep(el: Element, combo: string) {
    if (rt.ui.settingsUndo?.shortcuts) rt.setUi({ settingsUndo: { ...rt.ui.settingsUndo, shortcuts: undefined } });
    save(el, combo);
    stop();
  }
  rt.listen(container, 'click', (e: MouseEvent) => { if (isShortcutField(e.target)) record(e.target); });
  rt.listen(container, 'focusout', (e: FocusEvent) => { if (isShortcutField(e.target)) stop(); });
  const win = doc.defaultView;
  if (win) rt.listen(win, 'blur', stop);
  const showHeld = (e: KeyboardEvent) => { held = shortcuts.held(e); sync(); };
  rt.listen(container, 'keyup', (e: KeyboardEvent) => { if (rt.ui.recording && isShortcutField(e.target)) showHeld(e); }, true);
  // Capture phase, so recording wins over Margin's shortcuts themselves.
  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    const el = (e.target as any);
    if (!isShortcutField(el)) return;
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    if (!rt.ui.recording) {
      if (!plain || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      return void record(el);
    }
    if (e.key === 'Tab' && plain) return void stop(); // on to the next field, as in any form
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'Escape') return void stop();
    const f = fieldOf(el);
    if (!f) return;
    // Delete (or Backspace), alone: turned off.
    if ((e.key === 'Backspace' || e.key === 'Delete') && plain) return void keep(el, '');
    if (shortcuts.isModifier(e)) return void showHeld(e);
    if (e.repeat) return;
    const features = (rt.host.platform as { features?: Record<string, unknown> } | undefined)?.features;
    const combo = shortcuts.fromEvent(e);
    const wrong = combo ? shortcutWrong(f.id, combo, rt.state?.settings, features, macKeys())
      : shortcuts.isKey(e.code) ? shortcutWrong(f.id, '', null, null, macKeys()) : 'That key can’t be used in a shortcut.';
    if (wrong) {
      const move = combo && !!features?.appSearch && moveShortcut(f.id, combo, rt.state?.settings, features);
      if (move && combo) rt.setUi({ recording: null, settingsConflict: { id: f.id, other: move.other, combo } });
      return void status(f.id, wrong, true);
    }
    keep(el, combo!);
  }, true);

  // The rows themselves still come from the theme. Only Margin can supply an installed app's picture.
  function decorateBrowsers() {
    const root = view.rootElement();
    if (!root || !rt.vm?.settingsForm || !windowForm()) return;
    const rows = browserList((rt.state?.settings as any)?.browserSetup);
    for (const el of view.actionElements('settings.run', root)) {
      const id = view.actionOf(el)?.arg;
      if (typeof id !== 'string') continue;
      const f = rt.vm.settingsForm.fields.find(r => r.id === id);
      if (f?.title) el.setAttribute('aria-description', [f.title, f.note].filter(Boolean).join('. '));
      const browser = browserStepsOf(id);
      if (!browser || !f || rt.vm.settingsTab?.current.id !== 'browsing') continue;
      const b = rows.find(r => r.id === browser);
      if (!b) continue;
      el.setAttribute('aria-expanded', String(rt.ui.settingsBrowser === browser));
      el.setAttribute('aria-label', f.label + ' ' + b.name);
      const row = el.closest<HTMLElement>('.setting');
      if (!row) continue;
      row.dataset.browser = b.id;
      const image = row.querySelector<HTMLImageElement>('img[data-browser-icon]');
      if (image && image.src !== b.icon) image.remove();
      if (b.icon && image?.src !== b.icon) {
        const img = doc.createElement('img');
        img.src = b.icon; img.alt = ''; img.width = img.height = 22;
        img.setAttribute('data-browser-icon', '');
        img.style.cssText = 'flex:none;align-self:center;object-fit:contain';
        row.prepend(img);
      }
    }
  }
  rt.listen(container, 'click', (e: MouseEvent) => {
    const at = e.target as Element;
    if (at.closest('button')) return;
    const row = at.closest<HTMLElement>('.setting[data-browser]');
    if (row) row.querySelector('button')?.click();
  });
  const searchField = () => view.rootElement()?.querySelector<HTMLInputElement>('[m-input="settings-search"]') ?? null;
  const windowForm = () => !!rt.host.platform?.features?.appSearch;
  let beforeSearch: { el: Element, top: number }[] = [];
  const controls = (includeDisabled = false) => {
    const root = view.rootElement();
    if (!root) return [];
    const buttons = new Set(view.actionElements('settings.run', root));
    return [...root.querySelectorAll<HTMLElement>('m-settings input, m-settings select, m-settings textarea, m-settings button')]
      .filter(el => (isSetting(el) || buttons.has(el)) && (includeDisabled || !el.matches(':disabled')));
  };
  const idOf = (el: Element) => fieldOf(el)?.id || view.actionOf(el)?.arg;
  let focusId: string | null = null, restore = false;
  function category(id: string) {
    const found = rt.vm?.settingsTab?.searching && rt.vm.settingsForm?.fields.find(f => f.page === id && !f.disabled);
    focusId = found ? found.id : null;
    rt.setUi({ settingsCategory: id, settingsTarget: null, settingsBrowser: null, settingsSearch: '', settingsMore: false, recording: null, settingsConflict: null });
    return true;
  }
  function show(id: string) {
    const browser = id.startsWith('browser:') ? browserList((rt.state?.settings as any)?.browserSetup).find(b => b.id === id.slice(8)) : null;
    const page = browser ? 'browsing' : rowById.get(id)?.at ?? (Object.hasOwn(SHORTCUT_NAMES, id) ? 'keyboard' : null);
    if (!page) return false;
    focusId = browser ? 'browserSteps:' + browser.id : id;
    rt.setUi({ settingsCategory: page, settingsTarget: focusId, settingsBrowser: browser?.id ?? null, settingsSearch: '', settingsMore: false, recording: null });
    return true;
  }
  function type(text: string) {
    if (!windowForm()) return rt.setUi({ settingsSearch: text });
    if (!rt.ui.settingsSearch && rt.ui.settingsCategory) {
      beforeSearch = [...(view.rootElement()?.querySelectorAll('.settings-pane, .settings-nav, m-settings, .sheet-scroll') ?? [])].map(el => ({ el, top: el.scrollTop }));
    }
    rt.setUi({ settingsLast: rt.ui.settingsCategory || rt.ui.settingsLast, settingsCategory: null,
      settingsSearch: text, settingsTarget: null, settingsMore: false, settingsConflict: null });
  }
  let request = 0, recentState: unknown;
  function readChanges() {
    const n = ++request;
    void rt.host.ask?.('theme.changes', { of: 'settings' }).then(a => {
      if (a.ok && !gone && n === request) rt.setUi({ settingsChanges: changesOf(a.result) });
    });
  }
  let place: Comment | null = null, prior: HTMLInputElement | null = null;
  let announce: ReturnType<typeof setTimeout> | undefined, lastAnnouncement = '';
  function arrangeSearch() {
    if (!windowForm()) return;
    const input = searchField(), tab = rt.vm?.settingsTab;
    if (!input || !tab?.canSearch) { prior = null; recentState = null; return; }
    const fresh = prior !== input;
    // Opening Settings gives it the keys. Redrawing an existing page can leave them elsewhere.
    const takeFocus = fresh && focusFirst;
    focusFirst = true;
    prior = input; // Setting reduced motion below can render this same field again at once.
    const less = !!win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (less !== !!rt.ui.reducedMotionSettings) rt.setUi({ reducedMotionSettings: less });
    const front = tab.current.id === 'front';
    const root = view.rootElement()!;
    if ((front || tab.current.id === 'changes') && (recentState !== rt.state?.settings || fresh)) {
      recentState = rt.state?.settings;
      readChanges();
    }
    const label = input.closest<HTMLElement>('.settings-search'), slot = root.querySelector('.settings-pane m-settings');
    if (label && slot) {
      // Keep the same control, including selection and any marked text, when moving between the two headings.
      const active = focused() === input, start = input.selectionStart, end = input.selectionEnd;
      if (front && !label.hasAttribute('data-front')) {
        place = doc.createComment('');
        label.before(place);
        // (In a holder of its own: a child of the pane takes the theme's column, where the page's heading and settings are.)
        const holder = doc.createElement('div');
        holder.className = 'settings-front';
        holder.style.cssText = 'box-sizing:border-box;flex:none;padding-bottom:18px';
        slot.before(holder);
        holder.append(label);
        label.setAttribute('data-front', '');
        label.style.cssText = 'width:100%;max-width:760px;box-sizing:border-box;margin:0';
      } else if (!front && label.hasAttribute('data-front') && place?.isConnected) {
        const holder = label.closest('.settings-front');
        place.replaceWith(label);
        holder?.remove();
        label.removeAttribute('data-front');
        label.removeAttribute('style');
        place = null;
      }
      if (active && focused() !== input || takeFocus && front) {
        input.focus({ preventScroll: true });
        if (active) input.setSelectionRange(start, end);
      }
    }
    if (focusId || takeFocus && rt.ui.settingsTarget) {
      const target = focusId || rt.ui.settingsTarget;
      const control = controls(true).find(el => idOf(el) === target);
      const el = control?.matches(':disabled') ? control.closest<HTMLElement>('.setting') : control;
      if (el) {
        if (el !== control) el.tabIndex = -1;
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        focusId = null;
      }
    }
    if (restore) { for (const {el, top} of beforeSearch) el.scrollTop = top; restore = false; }
    const words = tab.searching ? tab.current.help : '';
    if (words !== lastAnnouncement) {
      lastAnnouncement = words;
      clearTimeout(announce);
      announce = setTimeout(() => {
        if (gone || !input.isConnected) return;
        let report = root.querySelector('[data-search-count]');
        if (!report) {
          report = doc.createElement('span');
          report.setAttribute('data-search-count', '');
          report.setAttribute('role', 'status');
          report.setAttribute('style', 'position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden');
          input.after(report);
        }
        report.textContent = words;
      }, 220);
    }
  }
  rt.listen(container, 'click', (e: MouseEvent) => {
    if (windowForm() && nameOf(e.target) === 'settings-search' && !rt.ui.settingsSearch && rt.ui.settingsCategory) type('');
  });
  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    if (e.isComposing || rt.ui.recording || rt.ui.prompt) return;
    const input = searchField();
    if (!input) return;
    const at = e.target as HTMLElement;
    const command = macKeys() ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (command && !e.altKey && !e.shiftKey && e.code === 'KeyF') {
      e.preventDefault();
      input.focus({ preventScroll: true });
      input.select();
      if (windowForm() && !rt.ui.settingsSearch && rt.ui.settingsCategory) type('');
      return;
    }
    if (at === input && e.key === 'Escape') {
      e.preventDefault();
      if (windowForm() && rt.ui.settingsLast) {
        restore = true;
        category(rt.ui.settingsLast);
        input.blur();
      } else if (rt.ui.settingsSearch) type(''); else input.blur();
      return;
    }
    if (!windowForm() || e.metaKey || e.ctrlKey || e.altKey) return;
    if (rt.ui.settingsBrowser && e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      focusId = rt.ui.settingsBrowser === 'more' ? 'moreBrowsers' : 'browserSteps:' + rt.ui.settingsBrowser;
      rt.setUi({ settingsBrowser: null, settingsTarget: null, settingsProfileHelp: false });
      return;
    }
    const line = idOf(at);
    if (typeof line === 'string' && line.startsWith('browserSteps:') && ['ArrowRight', 'ArrowLeft'].includes(e.key)) {
      e.preventDefault();
      if ((rt.ui.settingsBrowser === browserStepsOf(line)) === (e.key === 'ArrowLeft')) at.click();
      return;
    }
    if (at === input && ['ArrowDown', 'Enter'].includes(e.key)) {
      e.preventDefault();
      controls()[0]?.focus();
    } else if (e.key === 'ArrowUp' && at === controls()[0] && !at.matches('select,textarea')) {
      e.preventDefault(); input.focus();
    } else if (e.key.length === 1 && e.key.trim() && !at.matches('input,textarea,select,[contenteditable]') && !at.closest('dialog')) {
      e.preventDefault(); input.focus(); type(e.key); input.value = e.key;
    }
  });

  // Another category (or another search) starts at its top; what could be put back goes with the page it was on.
  let drawn: string | null = null;
  function turned() {
    const tab = rt.vm?.settingsForm ? rt.vm.settingsTab : null;
    const category = tab?.current.id;
    const now = tab?.searching ? `?${tab.query.trim()}` : category ?? null;
    if (now === drawn) return;
    const before = drawn;
    drawn = now;
    if (now == null && before && rt.host.platform?.features?.appSearch) {
      rt.setUi({ settingsCategory: null, settingsTarget: null, settingsLast: null, settingsMore: false, settingsMoveFrom: undefined, settingsChanges: undefined, settingsSearch: '', settingsBrowser: null });
      return;
    }
    if (before == null) return;
    if (rt.ui.settingsUndo) rt.setUi({ settingsUndo: null });
    if (now == null) return void (rt.ui.settingsSearch && rt.setUi({ settingsSearch: '' }));
    for (let el = view.rootElement()?.querySelector('m-settings') as Element | null | undefined; el; el = el.parentElement) {
      if (el.scrollTop > 0) { el.scrollTop = 0; break; }
    }
  }

  // The app's own keys (its hot keys, the menu's) wait while a combination is recorded, so pressing one reaches the page.
  let told = false;
  function tellKeys(on: boolean) {
    if (told === on) return;
    told = on;
    rt.host.perform?.('keys.recording', { on });
  }

  const acts = themeActs(rt);

  // Settings › Brief drawn for the first time (Margin.app's word on it not had yet): asked for.
  let briefAsked = false;
  function askBrief() {
    const space = rt.vm?.space.id;
    if (rt.vm?.launcher?.brief && space && !rt.ui.briefSession) {
      const request = Date.now();
      rt.setUi({ briefSession: { request, space } });
      rt.host.perform?.('brief.page', { request, space });
    }
    if (briefAsked || !rt.vm?.settingsForm?.fields.some((x) => x.id === 'briefAiLoading')) return;
    briefAsked = true;
    rt.host.perform?.('brief.ai.open');
  }

  return {
    afterRender() {
      keepTyped(false);
      // (A field gone while it recorded, its page left: no focusout comes.)
      if (rt.ui.recording && !rt.vm?.settingsForm?.fields.some((f) => f.id === rt.ui.recording)) stop();
      sync();
      askBrief();
      turned();
      arrangeSearch();
      decorateBrowsers();
      tellKeys(!!rt.ui.recording);
    },
    category, show,
    reset() {
      const patch = resetPatch({ ...rt.state?.settings });
      if (Object.keys(patch).length) void Promise.resolve(rt.host.send('updateSettings', { patch })).then(readChanges);
      return true;
    },
    onInput(name: string, value: string) {
      if (name === 'settings-search') type(String(value ?? '').slice(0, 100));
    },
    destroy() { gone = true; clearTimeout(announce); keepTyped(true); tellKeys(false); },
    /** A button of the form (settings.run). */
    run(id: string) {
      acts.pressed();
      const f = rt.vm?.settingsForm?.fields.find((x) => x.id === id && x.isButton);
      // The theme store, for the space shown (Margin.app's own window); a theme imported, followed or removed from here
      // over a browser.
      if (f?.disabled) return false;
      if (f && id === 'moreBrowsers') { rt.setUi({ settingsBrowser: rt.ui.settingsBrowser === 'more' ? null : 'more' }); return true; }
      if (f && id.startsWith('profileHelp:')) { rt.setUi({ settingsProfileHelp: !rt.ui.settingsProfileHelp }); return true; }
      if (f && id.startsWith('browserSettings:')) {
        const browser = id.slice(16);
        const row = browserList((rt.state?.settings as any)?.browserSetup).find(b => b.id === browser);
        if (row && browserState(row) !== 'ready') return show('browser:' + browser);
        return rt.host.perform?.('browser.fix', { browser, action: 'settings' }) === true;
      }
      // (The app opens the browser's own switch.)
      if (f && id.startsWith(PRIVATE_LOOK)) { void rt.host.send('private.allow', { browser: id.slice(PRIVATE_LOOK.length) }); return true; }
      if (f && id.startsWith('moveSaved:')) return rt.host.perform?.('browser.fix', { browser: id.slice(10), action: 'move' }) === true;
      if (f && id === 'cancelBrowser') return rt.host.perform?.('browser.fix', { browser: 'margin', action: 'cancel' }) === true;
      if (f && id.startsWith('replaceBrowser:')) return rt.host.perform?.('browser.fix', { browser: id.slice(15), action: 'replace' }) === true;
      if (f && id.startsWith('useBrowser:')) {
        const choice = rt.vm?.settingsForm?.fields.find(x => x.id === BROWSER_CHOICE);
        const b = id.slice(11);
        const option = choice?.options.find(o => o.id.split(':')[0] === b);
        return !!choice && !!option && saveValue(choice, option.id);
      }
      if (f && id === 'showMore') { rt.setUi({ settingsMore: true }); return true; }
      if (f && id === 'changes') return category('changes');
      // Margin's own updates (ui/updates.ts): the row's one button does what its state offers.
      if (f && id === 'updates') {
        const v = updatesOf(rt.state?.settings);
        return !!v && rt.host.perform?.('updates', { do: updateWords(v).act }) === true;
      }
      if (f && id === 'news' && builtNews()) return category('news');
      if (f && (id === 'news' || id === 'newsOnline' || id === 'updateByHand')) return rt.host.perform?.('updates', { do: id === 'updateByHand' ? 'page' : 'news' }) === true;
      if (f && id === 'showAI') return category('brief');
      if (f && id === 'putBack') {
        rt.setUi({ prompt: { id: 'reset-preferences', title: 'Put every setting back?', text: 'Your spaces, tabs, themes, link rules and keys stay.',
          actions: [{ id: 'reset', label: 'Put Back', danger: true }, { id: 'cancel', label: 'Cancel' }] } });
        return true;
      }
      if (f && id.startsWith('change:')) {
        const change = rt.ui.settingsChanges?.[Number(id.slice(7))];
        if (!change || !rt.host.ask) return false;
        void rt.host.ask('theme.turn', { rows: [change.id], on: !change.on }).then(a => {
          if (!a.ok || (a.result as any)?.same) status(id, 'This setting has changed again.', true);
          else readChanges();
        });
        return true;
      }
      if (f && id === 'editSpace') return rt.dispatch('space.edit', rt.vm?.space.id, 'behavior') !== false;
      if (f && id === 'textSize') return rt.dispatch(rt.host.platform?.features?.themeChanges ? 'theme.edit' : 'themes.open', undefined, 'behavior') !== false;
      if (f && id === 'archive') return rt.dispatch('archive.open', undefined, 'behavior') !== false;
      if (f && id === 'downloads') return rt.dispatch('activity.downloads', undefined, 'behavior') !== false;
      if (f && id === 'boosts') return rt.dispatch('boost.gallery', undefined, 'behavior') !== false;
      if (f && id === 'easels') return rt.dispatch('library.section', 'easels', 'behavior') !== false;
      if (f && id === 'accessHelp') return rt.host.perform?.('browser.fix', { browser: 'margin', action: 'access' }) === true;
      if (f && id === 'loginItems') return rt.host.perform?.('settings.login') === true;
      if (f && id === 'about') return rt.host.perform?.('settings.about') === true;
      if (f && id.startsWith('rule:')) return rt.dispatch('library.section', 'routing', 'behavior') !== false;
      if (id === 'useShortcut' && f && rt.ui.settingsConflict) {
        const { id: target, combo, other } = rt.ui.settingsConflict;
        const settings = rt.state?.settings;
        const move = moveShortcut(target, combo, settings, rt.host.platform?.features);
        rt.setUi({ settingsConflict: null });
        if (!move || other !== move.other) return false;
        rt.setUi({ settingsUndo: undoOf('resetShortcuts', settings, null) });
        status(target, null);
        status(other, 'Shortcut moved.');
        void rt.host.send('updateSettings', { patch: move.patch });
        return true;
      }
      if (id === 'appIcon' && f) return rt.behaviors?.appIcon.show() ?? false;
      if (id === 'spaceColor' && f) return rt.dispatch('space.editBackground', rt.vm?.space.id, 'behavior') !== false;
      if (id === 'linkRulesOpen' && f) return rt.dispatch('library.section', 'routing', 'behavior') !== false;
      if (id === 'importBrowser' && f) return rt.dispatch('import.open', undefined, 'behavior') !== false;
      if (id === 'themeEdit' && f) return rt.dispatch('theme.edit', undefined, 'behavior') !== false;
      if (id === 'themeStore' && f) return rt.dispatch('themes.open', undefined, 'behavior') !== false;
      const theme = acts.run(id, () => !!f && !!rt.vm?.settingsForm?.fields.some((row) => row.id === id && row.isButton));
      if (theme != null) return theme;
      // Settings › Brief (Margin.app on the Mac): a model, port or key asked for in the app's own prompt, a key removed,
      // a tier's AI tested (its line says what came of it).
      if (f && id === 'briefOpen') return rt.host.perform?.('brief.open') === true;
      const page = rt.ui.briefSession;
      if (f && page && (id === 'briefApps' || id === 'briefClearSaved' || id === 'briefMemory')) {
        const action = id === 'briefMemory' ? (page.activity?.storageError ? 'retry' : page.activity?.remembered ? 'forget' : 'remember')
          : id === 'briefClearSaved' ? 'clear' : page.activity?.enabled ? 'disable' : 'enable';
        return rt.host.perform?.('brief.activity', { request: page.request, space: page.space, action }) === true;
      }
      if (f && page && id === 'briefMorning') {
        return rt.host.perform?.('brief.morning', { request: page.request, space: page.space, enable: !page.enabled }) === true;
      }
      if (f && page && id === 'briefCalendar') {
        if (page.calendar?.status === 'pending') return false;
        if (page.calendar?.status === 'ready') {
          rt.setUi({ briefSession: { ...page, calendar: undefined } });
          return true;
        }
        const request = Date.now();
        const sent = rt.host.perform?.('brief.calendar', { request, space: page.space }) === true;
        rt.setUi({ briefSession: { ...page, calendar: { request, status: sent ? 'pending' : 'unavailable', events: [] } } });
        return sent;
      }
      if (f && (id === 'briefPreview' || id === 'briefDigest')) {
        const space = rt.vm?.space.id;
        if (!space || rt.ui.briefPreview?.mode === 'pending') return false;
        const request = Date.now();
        const digest = id === 'briefDigest';
        const sent = rt.host.perform?.(digest ? 'brief.digest' : 'brief.preview', { request, space }) === true;
        rt.setUi({ briefPreview: { request, space, digest, page: page?.request, mode: sent ? 'pending' : 'error', groups: [] } });
        return sent;
      }
      if (f && id.startsWith(BRIEF_TAB)) {
        const mid = id.slice(BRIEF_TAB.length);
        const state = rt.state;
        const space = rt.ui.briefPreview?.space;
        if (!state || !space || space !== rt.vm?.space.id) return false;
        if (rt.ui.briefPreview?.digest) {
          const { request, groups } = rt.ui.briefPreview;
          const source = groups.flatMap((g) => g.tabs).find((_, i) => sourceButton(request, i) === id);
          return !!source && rt.host.perform?.('brief.source', { space, request, source: source.id }) === true;
        }
        const live = Object.values(state.tabs ?? {}).find((t) => t.mid === mid && state.tabSpace?.[t.id] === space);
        if (!live && state.keptTabs?.[mid]?.spaceId !== space) {
          rt.setUi({ briefPreview: { ...rt.ui.briefPreview!, mode: 'changed', groups: [] } });
          return false;
        }
        return rt.dispatch('tab.activate', live?.id ?? mid, 'behavior');
      }
      if (f?.disabled) return false;
      if (f && id.startsWith(BRIEF_FORGET)) { rt.setUi({ prompt: forgetKeyPrompt(id.slice(BRIEF_FORGET.length), f.label) }); return true; }
      if (f && isBriefField(id)) {
        const ask = briefRequest(id);
        if (!ask) return false;
        if (id.startsWith(BRIEF_TEST)) status(id, 'Asking it…');
        return rt.host.perform?.(ask.name, ask.arg) === true;
      }
      // A space transition's preview (Margin.app on the Mac): the one chosen played over this window as it is.
      if (id === 'previewTransition' && f) {
        const chosen = (rt.host.getState()?.settings as { spaceTransition?: unknown } | undefined)?.spaceTransition;
        void Promise.resolve(rt.host.previewTransition?.(pickTransition(chosen, null))).then((shown) => status('previewTransition', shown === false ? 'Margin couldn’t show it now. Try again with its window in front.' : ''));
        return true;
      }
      // Settings › Browser's fixes (Margin.app on the Mac): what it did shows as the rows are read again.
      const fix = f ? browserFixOf(id) : null;
      if (fix) {
        if (fix.action === 'access' && (rt.host.getState()?.settings as any)?.browserSetup?.access === 'again') {
          return rt.host.perform?.('start.again') === true;
        }
        const done = rt.host.perform?.('browser.fix', fix) === true;
        const b = browserList((rt.state?.settings as any)?.browserSetup).find(b => b.id === fix.browser);
        if (done && b && (fix.action === 'extensions' || fix.action === 'check')) {
          if (fix.action === 'extensions' && !b.way) status(id, 'Waiting for ' + (b.short || b.name) + '…');
          return true;
        }
        if (done && (fix.action === 'compact' || fix.action === 'newTabs')) return true; // (its row goes, or says what to press)
        status(id, done ? (fix.action === 'quit' ? 'Asked it to quit…' : fix.action === 'register' ? 'Connecting…' : 'Opened.') : 'Margin couldn’t do it here.');
        return done;
      }
      // Clear history… (Margin.app): which range, asked in Margin's prompt; cleared on its answer (ui/host-app.ts).
      if (id === 'clearHistory' && f && rt.host.clearHistory) { rt.setUi({ prompt: clearHistoryPrompt() }); return true; }
      const steps = f ? browserStepsOf(id) : null;
      if (steps) {
        if (windowForm() && rt.vm?.settingsTab?.searching) {
          const setup = (rt.state?.settings as any)?.browserSetup;
          const row = browserList(setup).find(b => b.id === steps);
          if (row && !row.installed && setup.chosen !== steps && !rt.state?.spaces?.some(sp => sp.browser === steps)) {
            return rt.host.perform?.('browser.fix', { browser: steps, action: 'get' }) === true;
          }
        }
        const opening = !windowForm() || rt.ui.settingsBrowser !== steps || rt.vm?.settingsTab?.current.id !== 'browsing';
        if (windowForm()) focusId = id;
        rt.setUi({ settingsCategory: 'browsing', settingsBrowser: opening ? steps : null, settingsTarget: null, settingsProfileHelp: false, settingsSearch: '', recording: null });
        return true;
      }
      const undo = rt.ui.settingsUndo ?? null;
      const request = runField(f, (rt.host.platform as any)?.features?.shortcuts, undo);
      if (!request) return false;
      if (id === 'forgetPalette') {
        status('forgetPalette', 'Clearing…');
        void Promise.resolve(rt.host.send(request.type, request.payload)).then((done) => status('forgetPalette', forgotText(done)));
      } else if (id === 'wakeAll') {
        status('wakeAll', 'Waking…');
        void Promise.resolve(rt.host.send(request.type, request.payload)).then((woke) => status('wakeAll', wokeText(woke)));
      } else {
        // (What it takes away is kept, and its row offers it back; used, it's spent.)
        const back = id === 'resetShortcuts' && undo?.shortcuts ? null : undoOf(id, rt.state?.settings, rt.state?.airTraffic);
        rt.setUi({ settingsUndo: { ...undo, ...(id === 'resetShortcuts' ? { shortcuts: back?.shortcuts } : { rule: back?.rule }) } });
        void rt.host.send(request.type, request.payload);
      }
      return true;
    },
    busy: () => false,
  };
}

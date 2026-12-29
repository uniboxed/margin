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
import { pickTransition } from '../space-transitions.ts';
import { spaceThemesOn } from '../space-theme.ts';
import { themeActs } from '../theme-store/acts.ts';
import type { Rt } from '../runtime.ts';
import { type SettingsField, saveField, saveThemeField, runField, undoOf, browserFixOf, browserStepsOf, sitesSaid, shortcutWrong, moveShortcut, wokeText, forgotText, clearHistoryPrompt, BROWSER_CHOICE, SHORTCUT_FIELDS } from '../settings-form.ts';
import { smartState, briefRequest, forgetKeyPrompt, isBriefField, BRIEF_CHOOSE, BRIEF_FORGET, BRIEF_TEST, BRIEF_TAB, sourceButton } from '../brief-settings.ts';
import * as shortcuts from '../../../../extension/shared/shortcuts.ts';
import { isAppKey } from '../../../../extension/shared/app-keys.ts';

const NAMES: Set<string | undefined> = new Set(['setting-number', 'setting-toggle', 'setting-choice', 'setting-list', 'setting-shortcut', 'setting-color']); // (asked of any element's)
// A colour well shows #rrggbb only: a theme's other colours show as their nearest it can.
const wellColor = (v: string) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : /^#[0-9a-f]{3}$/i.test(v) ? `#${[...v.slice(1)].map((c) => c + c).join('')}`.toLowerCase() : '#000000');

type SettingsHost = Pick<Rt, 'view' | 'container' | 'doc' | 'host' | 'listen' | 'ui' | 'state' | 'setUi' | 'dispatch' | 'themeInfo'> & {
  readonly vm: { space: { id: string }, launcher?: { settingsPage?: boolean, brief?: unknown } | null, settingsForm: NonNullable<Rt['vm']>['settingsForm'], settingsTab?: NonNullable<Rt['vm']>['settingsTab'] } | null,
};

export function installSettings(rt: SettingsHost) {
  const { view, container, doc } = rt;
  // (`el`: an event's target, or an element: one of Margin's inputs if the view knows it.)
  const nameOf = (el: EventTarget | null) => view.inputs.get(el as Element);
  const isSetting = (el: Element | null) => !!el && NAMES.has(nameOf(el));
  // The field as the form has it now (not what the theme's scope says).
  const fieldOf = (el: EventTarget | null) => {
    const id = view.subjectOf(el as Element)?.id;
    return rt.vm?.settingsForm?.fields.find((f) => f.id === id) ?? null;
  };
  const macKeys = () => (rt.host.platform as { os?: string } | undefined)?.os !== 'win'; // (⌘ or Ctrl)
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
    // The active theme's own settings (fields Margin made from its theme.json) save only updateThemeSettings for it.
    const request = f?.fromTheme ? saveThemeField(f, value, rt.themeInfo ?? null) : saveField(f, value, settings);
    if (!request) { sync(); return false; } // back to what's saved
    if (f?.id === 'smartAsk' && value === true && rt.host.platform?.features?.ask && request.type === 'updateSettings' && !smartState(rt.state?.settings).on) {
      request.payload.patch.smartIntelligence = true;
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
    if (f?.id === BROWSER_CHOICE) rt.setUi({
      settingsCategory: 'browser', settingsBrowser: String(value), settingsSearch: '', recording: null,
      settingsStatus: { ...(rt.ui.settingsStatus ?? {}), [BROWSER_CHOICE]: { text: '', browser: String(value) } },
    });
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

  // The page's search field: what's typed finds settings in every category. ⌘F goes to it, Escape empties it.
  const searchField = () => view.rootElement()?.querySelector<HTMLInputElement>('[m-input="settings-search"]') ?? null;
  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    if (e.isComposing) return;
    const field = nameOf(e.target) === 'settings-search' ? e.target as HTMLInputElement : null;
    if (field && e.key === 'Escape') {
      e.preventDefault();
      if (rt.ui.settingsSearch) rt.setUi({ settingsSearch: '' }); else field.blur();
      return;
    }
    const command = macKeys() ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (!command || e.altKey || e.shiftKey || e.code !== 'KeyF') return;
    const to = searchField();
    if (!to) return;
    e.preventDefault();
    to.focus({ preventScroll: true });
    to.select();
  });

  // Another category (or another search) starts at its top; what could be put back goes with the page it was on.
  let drawn: string | null = null;
  function turned() {
    const tab = rt.vm?.settingsForm ? rt.vm.settingsTab : null;
    const category = tab?.current.id === 'browsing' ? `browser:${rt.ui.settingsBrowser ?? ''}` : tab?.current.id;
    const now = tab?.searching ? `?${tab.query.trim()}` : category ?? null;
    if (now === drawn) return;
    const before = drawn;
    drawn = now;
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
      tellKeys(!!rt.ui.recording);
    },
    onInput(name: string, value: string) {
      if (name === 'settings-search') rt.setUi({ settingsSearch: String(value ?? '').slice(0, 100) });
    },
    destroy() { gone = true; keepTyped(true); tellKeys(false); },
    /** A button of the form (settings.run). */
    run(id: string) {
      acts.pressed();
      const f = rt.vm?.settingsForm?.fields.find((x) => x.id === id && x.isButton);
      // The theme store, for the space shown (Margin.app's own window); a theme imported, followed or removed from here
      // over a browser.
      if (f?.disabled) return false;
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
        status(id, done ? (fix.action === 'quit' ? 'Asked it to quit…' : fix.action === 'register' ? 'Connecting…' : 'Opened.') : 'Margin couldn’t do it here.');
        return done;
      }
      // Clear history… (Margin.app): which range, asked in Margin's prompt; cleared on its answer (ui/host-app.ts).
      if (id === 'clearHistory' && f && rt.host.clearHistory) { rt.setUi({ prompt: clearHistoryPrompt() }); return true; }
      const steps = f ? browserStepsOf(id) : null;
      if (steps) { rt.setUi({ settingsCategory: 'browser', settingsBrowser: steps, settingsSearch: '', recording: null }); return true; }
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

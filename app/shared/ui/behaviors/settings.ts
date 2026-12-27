// The launcher's Settings form (ui/settings-form.ts): Margin's own inputs in
// the theme's `settings` part. A theme writes `<input m-input="setting-
// number">`, `setting-toggle`, `setting-shortcut`, `<select m-input=
// "setting-choice">` and `<textarea m-input="setting-list">` inside an
// `<m-for>` over `settingsForm.fields`; Margin keeps each in step with its
// field (value, checked, options, bounds, disabled, placeholder) and saves
// a change through the field's own rule, never the theme's. A shortcut
// field records the next key combination pressed in it (Escape cancels;
// a combination another shortcut has is refused with a word saying which),
// and Margin's own shortcuts wait meanwhile (`ui.recording`).
import { pickTransition } from '../space-transitions.ts';
import { spaceThemesOn } from '../space-theme.ts';
import { motionSummary } from '../theme-motion.ts';
import type { Rt } from '../runtime.ts';
import { saveField, saveThemeField, runField, browserFixOf, removePrompt, storePrompt, shortcutTaken, wokeText, forgotText, clearHistoryPrompt, SHORTCUT_HELP, UNLINK_PREFIX, STORE_TRY } from '../settings-form.ts';
import { briefRequest, isBriefField, BRIEF_CHOOSE, BRIEF_TEST, BRIEF_TAB, sourceButton } from '../brief-settings.ts';
import * as shortcuts from '../../../../extension/shared/shortcuts.ts';
import { appKeyValue, isAppKey } from '../../../../extension/shared/app-keys.ts';

const NAMES: Set<string | undefined> = new Set(['setting-number', 'setting-toggle', 'setting-choice', 'setting-list', 'setting-shortcut', 'setting-color']); // (asked of any element's)
// A colour well shows #rrggbb only: a theme's other colours show as their nearest it can.
const wellColor = (v: string) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : /^#[0-9a-f]{3}$/i.test(v) ? `#${[...v.slice(1)].map((c) => c + c).join('')}`.toLowerCase() : '#000000');

type SettingsHost = Pick<Rt, 'view' | 'container' | 'doc' | 'host' | 'listen' | 'ui' | 'state' | 'setUi' | 'dispatch' | 'themeInfo'> & {
  readonly vm: { space: { id: string }, launcher?: { settingsPage?: boolean, brief?: unknown } | null, settingsForm: NonNullable<Rt['vm']>['settingsForm'] } | null,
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
  const focused = () => (container as any).activeElement ?? doc.activeElement;
  const status = (key: string, text: string, error = false) => rt.setUi({ settingsStatus: { ...(rt.ui.settingsStatus ?? {}), [key]: text == null ? undefined : { text, error } } });

  function sync() {
    const root = view.rootElement();
    if (!root || !rt.vm?.settingsForm) return;
    for (const el of root.querySelectorAll('[m-input^="setting-"]')) {
      if (!isSetting(el)) continue;
      const f = fieldOf(el);
      if (!f) continue;
      const input = (el as any);
      if (input.disabled !== f.disabled) input.disabled = f.disabled;
      if (f.placeholder && input.placeholder !== f.placeholder) input.placeholder = f.placeholder;
      switch (nameOf(el)) {
        case 'setting-number':
          if (f.min != null) input.min = String(f.min);
          if (f.max != null) input.max = String(f.max);
          if (f.step) input.step = f.step;
          if (focused() !== el && input.value !== f.value) input.value = f.value;
          break;
        case 'setting-toggle':
          if (input.checked !== f.checked) input.checked = f.checked;
          if (f.id === 'instantHighlights' && input.getAttribute('aria-description') !== f.help) {
            input.setAttribute('aria-description', f.help);
            if (view.options.controlHints) input.dataset.help = f.help;
          }
          break;
        case 'setting-choice': {
          const key = f.options.map((o) => `${o.id}=${o.label}`).join('\n');
          if (input.__options !== key) {
            input.__options = key;
            input.replaceChildren(...f.options.map((o) => Object.assign(doc.createElement('option'), { value: o.id, textContent: o.label })));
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
          if (!f.recording && input.value !== f.value) input.value = f.value;
          if (f.recording && input.value) input.value = '';
          break;
        default: break;
      }
    }
  }

  function save(el: Element, value: string | boolean) {
    const f = fieldOf(el);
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
    const request = f?.fromTheme ? saveThemeField(f, value, rt.themeInfo ?? null) : saveField(f, value, rt.state?.settings);
    if (!request) { sync(); return false; } // back to what's saved
    void rt.host.send(request.type, request.payload);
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
  // A shortcut field: recording while it has the focus.
  rt.listen(container, 'focusin', (e: FocusEvent) => {
    const el = e.target;
    if (nameOf(el) !== 'setting-shortcut') return;
    const f = fieldOf(el);
    if (f) rt.setUi({ recording: f.id });
  });
  rt.listen(container, 'focusout', (e: FocusEvent) => {
    if (nameOf(e.target) === 'setting-shortcut' && rt.ui.recording) rt.setUi({ recording: null });
  });
  // Capture phase, so recording wins over Margin's shortcuts themselves.
  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    const el = (e.target as any);
    if (!rt.ui.recording || nameOf(el) !== 'setting-shortcut') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'Escape') return void el.blur();
    const f = fieldOf(el);
    if (!f) return;
    // Delete (or Backspace), alone: one of Margin.app's keys off.
    if ((e.key === 'Backspace' || e.key === 'Delete') && !e.metaKey && !e.ctrlKey && !e.altKey && isAppKey(f.id)) {
      status('shortcuts', SHORTCUT_HELP);
      save(el, '');
      return void el.blur();
    }
    const combo = shortcuts.fromEvent(e);
    if (!combo || !shortcuts.parse(combo)) return;
    if (isAppKey(f.id) && appKeyValue(f.id, combo) == null) return void status('shortcuts', 'This one takes a digit with ⌘, ⌥ or ⌃: it stands for 1 to 9.', true);
    const taken = shortcutTaken(f.id, combo, rt.state?.settings, (rt.host.platform as any)?.features?.shortcuts);
    if (taken) return void status('shortcuts', taken, true);
    status('shortcuts', SHORTCUT_HELP);
    save(el, combo);
    el.blur();
  }, true);

  // Settings' Themes drawn for the first time (its Refresh shown, the store not asked yet): Margin.app asked for its list.
  let storeAsked = false;
  let shareRequest = 0;
  async function confirmShare(id: string, prompt: NonNullable<ReturnType<typeof storePrompt>>) {
    const request = shareRequest;
    const space = rt.vm?.space.id;
    const themes = rt.host.userThemes;
    const root = view.rootElement();
    const css = await rt.host.shareCSS?.(prompt.id.slice('share-theme:'.length)).catch(() => undefined);
    // Never open a late confirmation over a new dialog or a different page.
    if (request !== shareRequest || !root?.isConnected || rt.ui.prompt || space !== rt.vm?.space.id || themes !== rt.host.userThemes ||
        !rt.vm?.settingsForm?.fields.some(row => row.id === id && row.isButton)) return;
    const advice = css && motionSummary(css);
    rt.setUi({ prompt: advice ? { ...prompt, text: prompt.text + ' ' + advice } : prompt });
  }
  function askStore() {
    if (storeAsked || !rt.vm?.settingsForm?.fields.some((x) => x.id === 'storeRefresh')) return;
    if (rt.host.themeStore?.state) return; // (told already)
    storeAsked = true;
    rt.host.perform?.('theme.store.open');
  }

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
    afterRender() { sync(); askStore(); askBrief(); },
    /** A button of the form (settings.run). */
    run(id: string) {
      shareRequest++;
      const f = rt.vm?.settingsForm?.fields.find((x) => x.id === id && x.isButton);
      // Themes (Margin.app): Import asks the app for its file picker; Remove asks first, in Margin's prompt.
      if (id === 'themeImport') {
        status('themeImport', 'Choose a theme’s folder or a .margintheme file…');
        return rt.host.perform?.('theme.import') === true;
      }
      // Load Unpacked asks for the app's folder picker; Unlink stops following a linked theme's folder (it stays).
      if (id === 'themeLink') {
        status('themeLink', 'Choose a theme’s folder…');
        return rt.host.perform?.('theme.link') === true;
      }
      if (id.startsWith(UNLINK_PREFIX) && f) {
        const themeId = id.slice(UNLINK_PREFIX.length);
        const done = rt.host.perform?.('theme.unlink', { id: themeId }) === true;
        if (done) status('themeLink', 'Unlinked: the theme stays as it was last drawn, now a copy; its folder isn’t followed any more.');
        return done;
      }
      // The theme store (Margin.app): its list asked again; a theme tried (downloaded, then previewed as an import is,
      // Use Theme installing it) or updated the same way. Report and Share ask first, in Margin's prompt.
      if (id === 'storeRefresh' && f) {
        storeAsked = true;
        status('storeRefresh', 'Loading the store’s themes…');
        return rt.host.perform?.('theme.store.open') === true;
      }
      if (id.startsWith(STORE_TRY) && f) {
        status(id, 'Downloading it…');
        return rt.host.perform?.('theme.store.try', { id: id.slice(STORE_TRY.length) }) === true;
      }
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
        const done = rt.host.perform?.('browser.fix', fix) === true;
        status(id, done ? (fix.action === 'quit' ? 'Asked it to quit…' : fix.action === 'register' ? 'Registering…' : 'Opened.') : 'Margin couldn’t do it here.');
        return done;
      }
      // Clear history… (Margin.app): which range, asked in Margin's prompt; cleared on its answer (ui/host-app.ts).
      if (id === 'clearHistory' && f && rt.host.clearHistory) { rt.setUi({ prompt: clearHistoryPrompt() }); return true; }
      const prompt = f ? removePrompt(id, rt.host.userThemes ?? []) ?? storePrompt(id, { userThemes: rt.host.userThemes ?? [], themeStore: rt.host.themeStore }) : null;
      if (prompt?.id.startsWith('share-theme:') && rt.host.shareCSS) {
        void confirmShare(id, prompt);
        return true;
      }
      if (prompt) { rt.setUi({ prompt }); return true; }
      const request = runField(f, (rt.host.platform as any)?.features?.shortcuts);
      if (!request) return false;
      if (id === 'forgetPalette') {
        status('forgetPalette', 'Clearing…');
        void Promise.resolve(rt.host.send(request.type, request.payload)).then((done) => status('forgetPalette', forgotText(done)));
      } else if (id === 'wakeAll') {
        status('wakeAll', 'Waking…');
        void Promise.resolve(rt.host.send(request.type, request.payload)).then((woke) => status('wakeAll', wokeText(woke)));
      } else {
        status('shortcuts', SHORTCUT_HELP);
        void rt.host.send(request.type, request.payload);
      }
      return true;
    },
    busy: () => false,
  };
}

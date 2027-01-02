// During a swipe the sidebar still owns its gesture. Draw just the selected
// Space's form, then hand the same controls to its theme when the slide ends.
import { View } from './render.ts';
import type { Rt } from './runtime.ts';
import { settingsContent } from './view-model.ts';
import { resolveSettings, type LoadedTheme } from './theme-loader.ts';
import { themeOwnSettings } from './theme-schema.ts';
import { chosenSide, sidebarSide } from './sidebar-side.ts';
import { wornId } from './theme-names.ts';
import { installSettings } from './behaviors/settings.ts';
import { isPackaged } from './themes/packages.ts';
import { toolbarPatch, toolbarShown } from './toolbar-shown.ts';

export type SettingsView = { view: View, restore(): void };

// Moving the form between roots can reset focus, a draft and scroll offsets.
// Capture only for the synchronous move, with no live observers or layout loop.
function handOff(view: View): SettingsView {
  const root = view.container;
  const field = root.activeElement as HTMLElement | null;
  const input = field?.matches('textarea, input.number, [m-input="settings-search"]') ? field as HTMLInputElement | HTMLTextAreaElement : null;
  const draft = input?.value;
  const start = input?.selectionStart, end = input?.selectionEnd;
  const scroll = [...root.querySelectorAll('.settings-pane, .settings-nav')].map(el => ({ el, y: el.scrollTop }));
  return { view, restore() {
    if (field?.isConnected) {
      if (input && draft != null && input.value !== draft) input.value = draft;
      field.focus({ preventScroll: true });
      if (input && start != null && end != null) input.setSelectionRange(start, end);
    }
    for (const { el, y } of scroll) if (y && el.isConnected) el.scrollTop = y;
  } };
}

type Ground = { appearance?: 'light' | 'dark', palette?: Record<string, string> | null };

export function startSettingsPage(rt: Rt, slot: HTMLElement, theme: LoadedTheme, spaceId: string, ground: Ground | null) {
  const { doc, host } = rt;
  // Imported layouts can depend on any part of their model. Only the bundled
  // layouts share this standalone slot and the inputs below.
  const target = theme.template.firstElementChild;
  const page = target?.querySelector(':scope > m-launcher');
  if (!target || !page || !isPackaged(theme.id)) return null;
  const worn = wornId(theme), info = { ...theme.manifest, worn };
  // (Show toolbar: this theme's, not the one still on screen.)
  const shown = () => toolbarShown(rt.state?.settings, info);
  const modelFor = () => {
    const { state, vm, ui } = rt;
    const space = vm?.spaces.find(s => s.id === spaceId);
    if (!space || !vm || !state?.settings || !state.spaces) return null;
    const { settings, spaces, airTraffic } = state;
    const side = sidebarSide(theme.manifest.layout, chosenSide(settings, worn));
    return {
      window: { ...vm.window, side }, space, launcher: { settingsPage: true, settingsOpen: true },
      settings: resolveSettings(theme.manifest, themeOwnSettings(settings, theme.manifest, worn)),
      ...settingsContent({ settings, spaces, airTraffic }, spaceId, { ...ui, theme: info, settingsNav: true, toolbar: { shown: shown(), own: false, page: true } }, host.platform, true),
    };
  };
  let state = rt.state, ui = rt.ui;
  let model = modelFor();
  if (!model) return null;
  const mount = doc.createElement('div');
  mount.style.cssText = 'position:absolute;inset:0;contain:strict;isolation:isolate;overflow:hidden';
  // Shadow boundaries still inherit custom properties. Keep the old theme's
  // changing colours out of the form, leaving the host's --m-* settings alone.
  mount.style.setProperty('--m-space-blend', 'initial');
  for (const name of getComputedStyle(slot)) {
    if (name.startsWith('--') && !name.startsWith('--m-')) mount.style.setProperty(name, 'initial');
  }
  const container = mount.attachShadow({ mode: 'open' });
  const view = new View(container, theme.template, {
    controlHints: !!host.appWindow, launcherOnly: { root: target, slot: page }, sheets: [theme.sheet, theme.settingsSheet],
    onAction(name, arg, info) {
      if (name === 'settings.category' || name === 'settings.run') rt.dispatch(name, arg, 'theme', info);
    },
    onInput: (name, value) => controls.onInput(name, value),
  });
  const controls = installSettings({
    view, container, doc, host, themeInfo: info,
    get vm() { return model; },
    get ui() { return rt.ui; },
    get state() { return rt.state; },
    setUi: rt.setUi, toolbarShown: shown,
    dispatch(name, arg, source, info) {
      if (name !== 'toolbar.toggle') return rt.dispatch(name, arg, source, info);
      void host.send('updateThemeSettings', { themeId: worn, patch: toolbarPatch(!shown()) });
      return true;
    },
    listen(target, type, fn, options) {
      target.addEventListener(type, fn, options);
      view.listeners.push(() => target.removeEventListener(type, fn, options));
    },
  }, slot.contains(doc.activeElement) || doc.activeElement === doc.body && !slot.querySelector('.settings-page'));
  view.update(model);
  const root = view.rootElement() as HTMLElement | null;
  const launcher = root?.querySelector('m-launcher') as HTMLElement | null;
  if (!root || !launcher?.querySelector('.settings-page')) { view.destroy(); return null; }
  // The existing slot already accounts for the sidebar, toolbar and frame.
  for (const el of [root, launcher]) {
    el.style.setProperty('position', 'absolute', 'important');
    el.style.setProperty('inset', '0', 'important');
    el.style.setProperty('margin', '0', 'important');
  }
  root.setAttribute('m-page-state', 'empty');
  root.toggleAttribute('m-instant-highlights', state?.settings?.instantHighlights === true);
  if (ground?.appearance) {
    root.setAttribute('m-background', '');
    root.setAttribute('m-appearance', ground.appearance);
    for (const [name, value] of Object.entries(ground.palette ?? {})) root.style.setProperty(name, value);
  }
  slot.appendChild(mount);
  controls.afterRender();
  return {
    theme, view, controls, spaceId,
    get vm() { return model; },
    update() {
      if (state === rt.state && ui.settingsCategory === rt.ui.settingsCategory && ui.settingsBrowser === rt.ui.settingsBrowser && ui.settingsProfileHelp === rt.ui.settingsProfileHelp && ui.recording === rt.ui.recording && ui.settingsStatus === rt.ui.settingsStatus && ui.settingsSearch === rt.ui.settingsSearch && ui.settingsTarget === rt.ui.settingsTarget && ui.settingsChanges === rt.ui.settingsChanges && ui.settingsMore === rt.ui.settingsMore && ui.settingsConflict === rt.ui.settingsConflict && ui.settingsUndo === rt.ui.settingsUndo) return;
      state = rt.state;
      root.toggleAttribute('m-instant-highlights', state?.settings?.instantHighlights === true);
      ui = rt.ui;
      model = modelFor();
      view.update(model);
      controls.afterRender();
    },
    take: () => handOff(view),
    remove() { controls.destroy(); view.destroy(); mount.remove(); },
  };
}

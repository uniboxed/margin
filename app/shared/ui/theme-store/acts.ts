// What's done with the themes people add (docs/THEME-STORE.md): one imported, followed, tried from the store, updated,
// shared, saved as a file, reported or removed. The requests are Margin.app's (ui/host-app.ts perform); each says how it went on a line
// of its own (`ui.settingsStatus`, by the same keys as before: `themeImport`, `storeTry:<id>` …), wherever that line is
// drawn: the theme store (ui/theme-store/page.ts), or Settings over a browser (ui/behaviors/settings.ts).
import type { Rt } from '../runtime.ts';
import { motionSummary } from '../theme-motion.ts';
import { removePrompt, REMOVE_PREFIX, storePrompt, STORE_TRY, THEME_EXPORT, UNLINK_PREFIX } from '../settings-form.ts';
import { spaceThemeId, spaceThemesOn, themeChoices } from '../space-theme.ts';

type ActsHost = Pick<Rt, 'view' | 'host' | 'ui' | 'setUi' | 'state'> & { readonly vm: { space: { id: string } } | null };

export function themeActs(rt: ActsHost) {
  const status = (key: string, text: string) => rt.setUi({ settingsStatus: { ...(rt.ui.settingsStatus ?? {}), [key]: { text, error: false } } });
  const ask = (name: string, arg?: unknown) => rt.host.perform?.(name, arg) === true;
  /** The spaces drawn in the theme Remove is for, and the one they'd have then; null where spaces have no theme of theirs. */
  function changed(key: string) {
    const features = (rt.host.platform as { features?: Record<string, any> } | undefined)?.features;
    if (!key.startsWith(REMOVE_PREFIX) || !spaceThemesOn(features)) return null;
    const id = key.slice(REMOVE_PREFIX.length), choices = themeChoices(features), left = choices.filter((c) => c.id !== id);
    const next = spaceThemeId(null, rt.state?.settings, features, left);
    return {
      names: (rt.state?.spaces ?? []).filter((s) => spaceThemeId(s, rt.state?.settings, features, choices) === id).map((s) => s.name || 'Space'),
      next: left.find((c) => c.id === next)?.name ?? next,
    };
  }
  let request = 0; // (the last press: an answer to an earlier one opens nothing)

  async function confirmShare(prompt: NonNullable<ReturnType<typeof storePrompt>>, still: () => boolean) {
    const mine = request;
    const space = rt.vm?.space.id;
    const themes = rt.host.userThemes;
    const root = rt.view.rootElement();
    const css = await rt.host.shareCSS?.(prompt.id.slice('share-theme:'.length)).catch(() => undefined);
    // Never open a late confirmation over a new dialog or a different page.
    if (mine !== request || !root?.isConnected || rt.ui.prompt || space !== rt.vm?.space.id || themes !== rt.host.userThemes || !still()) return;
    const advice = css && motionSummary(css);
    rt.setUi({ prompt: advice ? { ...prompt, text: prompt.text + ' ' + advice } : prompt });
  }

  return {
    /** Something else was pressed: an answer on its way opens nothing. */
    pressed() { request++; },
    /** One of a theme's buttons, by its key. `still`: whether it's still there to be asked about (a share's check takes a
     *  moment). null: not one of these. */
    run(key: string, still: () => boolean): boolean | null {
      // Import asks the app for its file picker; Load Unpacked for a folder; Unlink stops following one (the theme stays).
      if (key === 'themeImport') { status(key, 'Choose a theme’s folder or a .margintheme file…'); return ask('theme.import'); }
      if (key === 'themeLink') { status(key, 'Choose a theme’s folder…'); return ask('theme.link'); }
      if (!still()) return null;
      if (key.startsWith(UNLINK_PREFIX)) {
        const done = ask('theme.unlink', { id: key.slice(UNLINK_PREFIX.length) });
        if (done) status('themeLink', 'Unlinked: the theme stays as it was last drawn, now a copy; its folder isn’t followed any more.');
        return done;
      }
      // The theme store's list asked again; a theme of it tried (downloaded, then previewed as an import is, Use Theme
      // installing it) or updated the same way.
      if (key === 'storeRefresh') { status(key, 'Loading the store’s themes…'); return ask('theme.store.open'); }
      if (key.startsWith(STORE_TRY)) { status(key, 'Downloading it…'); return ask('theme.store.try', { id: key.slice(STORE_TRY.length) }); }
      // Save a Copy asks the app where, in its save panel: the theme as a file, to keep, send or import elsewhere.
      if (key.startsWith(THEME_EXPORT)) { status(key, 'Choose where to save it…'); return ask('theme.export', { id: key.slice(THEME_EXPORT.length) }); }
      // Remove, Report and Share ask first, in Margin's prompt.
      const prompt = removePrompt(key, rt.host.userThemes ?? [], changed(key)) ?? storePrompt(key, { userThemes: rt.host.userThemes ?? [], themeStore: rt.host.themeStore });
      if (!prompt) return null;
      if (prompt.id.startsWith('share-theme:') && rt.host.shareCSS) void confirmShare(prompt, still); else rt.setUi({ prompt });
      return true;
    },
  };
}

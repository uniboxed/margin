// A space's icon and a folder's, picked in Margin's own panel (ui/icon-picker/panel.ts), in every theme:
// - the icon field of the space editor and of Create a Space (`m-input="space-emoji"`, `new-space-emoji`): a click on it,
//   or Space or ↓ in it, opens the panel under it; what's picked goes in the field, which has the keys again. A character
//   typed in the field itself takes the place of the one there (ui/icon-text.ts `oneIcon`);
// - `space.icon` and `folder.icon` ("Change Icon…" in their menus): opened where the menu was, saved as it's picked.
// A press outside it, or what it's for gone, closes it with nothing changed.
import type { Rt } from '../runtime.ts';
import { themeChoices } from '../space-theme.ts';
import { createIconPanel } from '../icon-picker/panel.ts';

const FIELDS = ['space-emoji', 'new-space-emoji'];

export function installIconPicker(rt: Rt) {
  const { container, view } = rt;
  let open: { panel: ReturnType<typeof createIconPanel>, field: HTMLInputElement | null, there: () => boolean } | null = null;

  function close({ back = false } = {}) {
    const was = open;
    if (!was) return false;
    open = null;
    was.panel.destroy();
    if (was.field?.isConnected) {
      was.field.setAttribute('aria-expanded', 'false');
      if (back) { was.field.focus({ preventScroll: true }); was.field.select(); }
    }
    rt.panelChanged();
    return true;
  }
  function show(value: string, near: { left: number, top: number, bottom: number }, pick: (icon: string) => void, there: () => boolean, field: HTMLInputElement | null = null) {
    rt.behaviors.menus?.close();
    rt.behaviors.backgroundPicker?.close();
    close();
    const panel = createIconPanel({ rt, value, near, close: () => close({ back: true }), pick: (icon) => { close({ back: true }); if (there() && icon !== value) pick(icon); } });
    open = { panel, field, there };
    field?.setAttribute('aria-expanded', 'true');
    rt.panelChanged();
    return true;
  }

  const fieldAt = (target: EventTarget | null) => (target && FIELDS.includes(view.inputs.get(target as Element) ?? '') ? target as HTMLInputElement : null);
  function showFor(field: HTMLInputElement) {
    const { editor, ends } = rt.behaviors, box = field.getBoundingClientRect();
    if (view.inputs.get(field) === 'space-emoji') {
      const id = rt.ui.editor?.spaceId;
      return !!id && show(rt.ui.editor!.emoji, box, editor.setIcon, () => rt.ui.editor?.spaceId === id, field);
    }
    return !!rt.ui.newSpace && show(rt.ui.newSpace.emoji, box, ends.setIcon, () => !!rt.ui.newSpace, field);
  }
  /** `space.icon`, `folder.icon`: for one there is, where it was asked from (a menu, a theme's button). */
  function openFor(kind: 'space' | 'folder', id: string, info?: { point?: { x: number, y: number }, element?: Element } | null) {
    const its = () => (kind === 'space' ? rt.state?.spaces : rt.state?.folders)?.find((x) => x.id === id) as { name?: string, emoji?: string, color?: string, theme?: string } | undefined;
    const now = its(), box = info?.element?.getBoundingClientRect(), { x, y } = info?.point ?? { x: 24, y: 56 };
    if (!now) return false;
    return show(now.emoji ?? '', box ?? { left: x, top: y, bottom: y - 6 }, (icon) => {
      if (kind === 'folder') { rt.dispatch('folder.setIcon', { folder: id, emoji: icon }, 'behavior'); return; }
      // (Its name, colour and theme as they are: `space.update` takes them all; its theme none when the one it had isn't
      // there any more, as the editor saves it.)
      const sp = its()!, features = (rt.host.platform as { features?: Record<string, any> } | undefined)?.features;
      rt.dispatch('space.update', {
        space: id, name: sp.name || 'Space', emoji: icon || null, color: /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(sp.color ?? '') ? sp.color : null,
        theme: sp.theme && themeChoices(features).some((c) => c.id === sp.theme) ? sp.theme : null, painted: null,
      }, 'behavior');
    }, () => !!its());
  }

  // (A press on the field it's open for is the click's, below: it closes it.)
  rt.listen(container, 'pointerdown', (e: PointerEvent) => {
    if (open && !open.panel.owns(e.target) && e.target !== open.field) close();
  }, true);
  rt.listen(rt.doc, 'pointerdown', (e: PointerEvent) => {
    if (open && container.nodeType !== 9 && e.target !== (container as ShadowRoot).host) close();
  }, true);
  rt.listen(container, 'click', (e: MouseEvent) => {
    const field = fieldAt(e.target);
    if (!field) return;
    if (open?.field === field) close({ back: true }); else showFor(field);
  });
  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    const field = fieldAt(e.target);
    if (!field || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || (e.key !== ' ' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    showFor(field);
  });
  // (A theme's own `maxlength` would cut an emoji of many parts in two.)
  rt.listen(container, 'focusin', (e: FocusEvent) => {
    const field = fieldAt(e.target);
    if (!field) return;
    field.removeAttribute('maxlength');
    field.setAttribute('aria-haspopup', 'dialog');
    field.select();
  });

  return {
    openFor, close: () => close(),
    get shown() { return !!open; },
    rect: () => open?.panel.rect() ?? null,
    /** For the tests: its parts are closed to the page. */
    parts: () => open?.panel.root ?? null,
    afterRender() { if (open && !open.there()) close(); },
    busy: () => !!open,
    destroy() { close(); },
  };
}

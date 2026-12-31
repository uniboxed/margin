import { commandKeys } from '../command-view.ts';
import { hoverSelector } from '../hover-marks.ts';
import { panelAt } from '../panel-root.ts';
import type { Rt } from '../runtime.ts';
import { arcadiaBuilt } from '../themes/packages.ts';

/** What a hint shows of a control's help: an address its site and the start of its path, long words their start; it
 *  points at a thing, it isn't the place to read it whole (the screen reader's label is). */
export function hintWords(help: string) {
  const address = /^https?:\/\/\S+$/i.test(help);
  const text = address ? help.replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/$/, '') : help;
  const most = address ? 60 : 140;
  return text.length > most ? text.slice(0, most - 1).trimEnd() + '…' : text;
}

// One owner for both the label over a space and the floating control hint. (Which spaces show theirs is the theme's:
// Arcadia, as Arc, only its dots.)
// Crossing an icon or keycap inside that control keeps the original dwell.
export function installHints(rt: Rt) {
  const { view, doc } = rt;
  const compact = arcadiaBuilt(rt.themeInfo.id);
  if (!compact && !view.options.controlHints) return {};
  const selector = compact ? '[data-help], .spaces button.chip' : '[data-help]';
  const hover = hoverSelector(rt.host.windowHover);
  let hint: HTMLElement | null = null;
  let owner: HTMLElement | null = null;
  let pressed: HTMLElement | null = null; // the one just pressed: its label isn't shown again until the pointer has left it
  let waiting: ReturnType<typeof setTimeout> | null = null;
  function hide(press?: Element | null) {
    if (press) pressed = press.closest<HTMLElement>(selector);
    if (waiting != null) rt.cancel(waiting);
    waiting = null;
    owner?.removeAttribute('m-hover-hint');
    hint?.remove();
    hint = owner = null;
  }

  function blocked(button: HTMLElement) {
    return !button.isConnected || rt.vm?.prompt
      || (rt.ui.menu && !button.closest('m-menu'))
      || (rt.ui.palette.open && !/^palette\.(?!open)/.test(view.actionOf(button)?.name ?? ''))
      || button.closest('[hidden], [inert], [m-closing], .m-dragging, .m-resizing, [aria-haspopup][aria-expanded=true]')
      || (rt.behaviors.toolbar.busy?.() && !button.closest('m-site-panel'));
  }
  function show() {
    waiting = null;
    const button = owner;
    const root = view.rootElement();
    if (!root || !button || blocked(button) || !button.dataset.help
      || !button.matches(hover)) return hide();
    // Only a real dwell reads layout or looks up a binding. A disabled or
    // unknown shortcut gets no badge, and the label remains accessible.
    const rect = button.getBoundingClientRect();
    if (!rect.width || !rect.height) return hide();
    const tip = doc.createElement('m-tool-hint');
    tip.setAttribute('aria-hidden', 'true');
    tip.textContent = hintWords(button.dataset.help ?? '');
    // (Its kind, for the theme to draw it: `data-help-kind` on the control, `m-kind` on the hint, e.g. a row's title.)
    if (button.dataset.helpKind && /^[a-z][a-z0-9-]{0,31}$/.test(button.dataset.helpKind)) tip.setAttribute('m-kind', button.dataset.helpKind);
    const action = view.actionOf(button)?.name;
    const command = button.dataset.tool === 'sidebar' || action === 'sidebar.toggle' ? 'toggle-sidebar'
      : action === 'toolbar.toggle' ? 'toggle-toolbar' : button.dataset.tool === 'copy' || action === 'tab.copyUrl' ? 'copy-url' : null;
    if (command) {
      const keys = commandKeys(command, rt.state?.settings, rt.host.platform.features?.shortcuts);
      if (keys) {
        const badge = doc.createElement('kbd');
        badge.textContent = keys;
        tip.append(badge);
      }
    }
    // Keep private labels in the same closed root as their controls. A
    // modal also has to draw its hint inside the browser's top layer.
    const tree = button.getRootNode();
    const panel = tree instanceof ShadowRoot && panelAt(tree.host) === tree ? tree : null;
    const parent = panel ? button.closest('dialog:modal') ?? panel : root;
    // A transformed Library can be the fixed-position containing block.
    if (panel) tip.style.left = tip.style.top = '0px';
    parent.append(tip);
    const k = panel ? 1 : rt.scale() || 1;
    const origin = panel ? tip.getBoundingClientRect() : null;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const x = (rect.left + rect.width / 2) * k - w / 2;
    tip.style.left = Math.max(5, Math.min(Math.round(x), rt.win.innerWidth * k - w - 5)) - (origin?.left ?? 0) + 'px';
    const below = rect.bottom * k + 6;
    const y = below + h + 5 < rt.win.innerHeight * k ? below : rect.top * k - h - 6;
    tip.style.top = Math.max(5, Math.min(Math.round(y), rt.win.innerHeight * k - h - 5)) - (origin?.top ?? 0) + 'px';
    hint = tip;
  }
  function pointAt(target: Element | null, moved: boolean) {
    // Nested controls (e.g. Reset in a pinned row) have their own label.
    const button = target?.closest<HTMLElement>(selector);
    if (owner && button === owner) return;
    if (owner) hide();
    if (button !== pressed) pressed = null;
    if (!moved || pressed) return;
    if (!button || blocked(button)) return;
    if (button.dataset.help) waiting = rt.later(show, 550);
    else if (compact && button.classList.contains('chip')) button.setAttribute('m-hover-hint', '');
    else return;
    owner = button;
  }
  return {
    hide, pointAt, destroy: hide,
    afterRender() {
      if (owner && (blocked(owner) || (hint && hint.firstChild?.textContent !== hintWords(owner.dataset.help ?? '')))) hide();
    },
  };
}

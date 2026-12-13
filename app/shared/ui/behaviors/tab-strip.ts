// A managed strip is the theme's existing list. Keep its bindings, row identity,
// actions and drag targets. Only a change of placement moves the list.
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';
import { stripStyle } from '../tab-strip-style.ts';

export function installTabStrip({ theme, view, doc }: Rt) {
  if (theme.manifest?.layout?.tabStrip !== 'managed') return null;
  let strip: HTMLElement | null = null;
  let home: Comment | null = null;
  let current: Element | null | undefined;
  let supported: boolean | undefined;
  function wheel(event: WheelEvent) {
    // A vertical mouse wheel on a horizontal strip. Leave trackpad panning
    // and modified gestures to the engine.
    if (!strip?.hasAttribute('horizontal') || event.deltaX || !event.deltaY
      || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
    if (strip.scrollWidth <= strip.clientWidth) return;
    event.preventDefault();
    const scale = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? strip.clientWidth : 1;
    strip.scrollLeft += event.deltaY * scale;
  }
  function restore() {
    if (!strip) return;
    if (strip.firstElementChild) home?.replaceWith(strip.firstElementChild);
    strip.removeEventListener('wheel', wheel);
    strip.remove();
    view.rootElement()?.removeAttribute('m-tab-position');
    view.container.adoptedStyleSheets = view.container.adoptedStyleSheets.filter(s => s !== stripStyle(doc));
    strip = null;
    home = null;
    current = undefined;
  }
  function place(vm: ViewModel) {
    const { tabPosition: position, pageOutside } = vm.window;
    if (position === 'sidebar' || pageOutside) return restore();
    if (!strip) {
      // Moving a conditional list out of its block would orphan it when the
      // condition changes. Leave such layouts in the author's hands.
      if (supported === undefined) {
        const nodes = theme.template.querySelectorAll('m-page,[m-drop="tabs"]');
        supported = nodes.length === 2 && ![...nodes].some(el => el.closest('m-if,m-else,m-for'));
      }
      if (!supported) return;
      const page = view.pageEl;
      const [list, more] = view.marked('m-drop', 'tabs');
      if (!page || !list || more || list.contains(page)) return;
      home = doc.createComment('tabs');
      list.before(home);
      strip = doc.createElement('m-tab-strip');
      view.container.adoptedStyleSheets = [stripStyle(doc), ...view.container.adoptedStyleSheets];
      strip.append(list);
      page.append(strip);
    }
    const root = view.rootElement()!;
    if (root.getAttribute('m-tab-position') !== position) {
      root.setAttribute('m-tab-position', position);
      const horizontal = position !== 'vertical';
      strip.toggleAttribute('horizontal', horizontal);
      if (horizontal) strip.addEventListener('wheel', wheel, { passive: false });
      else strip.removeEventListener('wheel', wheel);
      current = undefined;
    }
  }
  function afterRender(vm: ViewModel, prev: ViewModel | null) {
    if (!strip || (current !== undefined && vm.space === prev?.space && vm.window === prev.window)) return;
    const active = strip.querySelector('[aria-current="true"],.split-pane-btn:is(.active,.on),[m-drag="tab"]:is(.active,.on)');
    if (active && (active !== current || vm.window !== prev?.window || vm.space.rows.length !== prev.space.rows.length)) {
      active.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    } else if (!active && (current === undefined || vm.space.id !== prev?.space.id)) {
      strip.scrollTo(0, 0);
    }
    current = active;
  }
  return { place, afterRender, destroy: restore };
}

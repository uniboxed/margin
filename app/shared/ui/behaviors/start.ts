// One tab for the first start and Import. Only load its script once the tab is shown.
import type { Rt } from '../runtime.ts';
import type { View } from '../start/messages.ts';
import type { ViewModel } from '../view-model.ts';
import { panelRoot } from '../panel-root.ts';
import { stepsFor } from '../browsers/steps.ts';

const asked = new WeakMap<object, View>();

export function installStart(rt: Rt) {
  let mount: HTMLElement | null = null;
  let waiting: { key: string, el: HTMLElement, page?: ReturnType<typeof import('../start/page.ts').startPage> } | null = null;
  function removeSteps() {
    waiting?.page?.destroy();
    waiting?.el.remove();
    waiting = null;
  }
  let root: ShadowRoot | null = null;
  let page: ReturnType<typeof import('../start/page.ts').startPage> | undefined;
  function hide() {
    page?.destroy();
    page = undefined;
    mount?.remove();
    mount = root = null;
  }
  function take() {
    const view = asked.get(rt.host);
    asked.delete(rt.host);
    return view;
  }
  return {
    aim(view: View) {
      asked.set(rt.host, view);
      if (page) page.draw(take());
    },
    afterRender(vm: ViewModel) {
      if (rt.view.holdLauncher) return;
      const slot = vm.launcher?.start ? rt.view.rootElement()?.querySelector<HTMLElement>('m-launcher') : null;
      if (!slot) return hide();
      if (mount?.parentNode === slot) { if (page) page.draw(take()); return; }
      hide();
      const el = mount = rt.doc.createElement('div');
      el.dataset.start = '';
      el.style.cssText = 'all:initial!important;display:block!important;contain:strict!important;overflow:auto!important;border-radius:inherit!important;' +
        (rt.win.getComputedStyle(slot).position === 'static' ? 'position:relative!important;height:100%!important;width:100%!important' : 'position:absolute!important;inset:0!important');
      slot.append(el);
      root = panelRoot(el, rt, 'start', '');
      void rt.host.startScript?.().then(script => {
        if (el !== mount || !root) return;
        if (script) page = script.startPage(rt, root, take());
        else root.append('Margin couldn’t open Set Up. Close this tab and try again.');
      });
    },
    steps(note: HTMLElement | null, browser?: string, title?: string, icon?: string) {
      const setup = (rt.state?.settings as any)?.browserSetup;
      const key = JSON.stringify([browser, title, icon]);
      if (!note || !browser || !rt.host.platform.features?.firstStart || !setup || setup.older) {
        removeSteps();
        return;
      }
      if (waiting && waiting.key === key && waiting.el.parentNode === note) {
        waiting.page?.draw();
        return;
      }
      removeSteps();
      if (!stepsFor(setup, browser).some(step => !step.done)) return;
      const el = rt.doc.createElement('div');
      el.dataset.start = 'steps';
      el.style.cssText = 'position:absolute!important;inset:0!important;overflow:hidden!important;pointer-events:auto!important;z-index:2!important;border-radius:inherit';
      note.append(el);
      waiting = { key, el };
      const root = panelRoot(el, rt, 'start', '');
      void rt.host.startScript?.().then(script => {
        if (waiting?.el !== el) return;
        if (!script) return removeSteps();
        waiting.page = script.startPage(rt, root, undefined, { browser, title: title || 'This page', icon });
      });
    },
    destroy() { hide(); removeSteps(); },
    parts: () => root,
  };
}

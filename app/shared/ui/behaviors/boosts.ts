import { boosts, boostSite, fonts, initialBoost, sizes, tones, type Boost } from '../../../../extension/shared/boosts.ts';
import { PANEL_STYLE } from '../easel-style.ts';
import type { Rt } from '../runtime.ts';

const style = PANEL_STYLE + `
dialog[open]{display:grid;place-items:center}
main{width:min(440px,100%);min-width:0;max-height:100%;height:auto;overflow:auto}
header{padding:16px 20px;justify-content:space-between;font-size:17px;letter-spacing:-.02em}
section{flex:none;padding:16px 20px;display:grid;gap:13px}
label{display:flex;align-items:center;justify-content:space-between;gap:12px}
select{max-width:70%;min-width:110px;color:inherit;font:inherit;padding:6px;background:var(--surface);border-radius:calc(var(--r)*.6);border:var(--edge)}
input[type=checkbox]{appearance:auto;accent-color:var(--key);width:17px;height:17px}
article{display:flex;align-items:center;gap:14px;min-height:94px;padding:16px;border-radius:var(--r);background:var(--surface);box-shadow:var(--lift);overflow-wrap:anywhere}
i{flex:none;width:54px;height:54px;border-radius:50%;background:radial-gradient(circle at 30% 25%,#fff6b5,#f59278 32%,#b078d7 60%,#5383c4)}
small{font-size:12px;opacity:.76}
footer{justify-content:flex-end;gap:8px;padding:12px 16px;border-top:1px solid var(--line)}
footer button:first-child{margin-right:auto}
[hidden]{display:none}
`;

export function installBoosts(rt: Rt) {
  const { doc, container } = rt;
  let close: (() => void) | null = null;
  const saved = () => boosts(rt.host.getState()?.settings?.siteBoosts);
  function open() {
    if (close || rt.behaviors.easels.busy()) return false;
    const site = boostSite(rt.vm?.tab?.url ?? '');
    const list = saved();
    rt.behaviors.menus.close();
    rt.behaviors.ends.closeLibrary();
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
      const elem = doc.createElement(tag);
      elem.textContent = text;
      return elem;
    };
    const host = el('div');
    host.setAttribute('data-boosts', '');
    const shadow = host.attachShadow({ mode: 'closed' });
    const dialog = el('dialog');
    dialog.setAttribute('aria-label', 'Site Boosts');
    dialog.dataset.theme = rt.themeInfo.id;
    dialog.style.setProperty('--tint', rt.vm?.space.color || '#bac7fd');
    const appearance = rt.view.rootElement()?.getAttribute('m-appearance');
    if (appearance === 'light' || appearance === 'dark') dialog.style.colorScheme = appearance;
    const main = el('main'), header = el('header'), body = el('section'), footer = el('footer');
    const error = el('small');
    error.setAttribute('role', 'alert');
    header.append(el('strong', 'Site Boosts'));
    const cancel = el('button', 'Cancel'), save = el('button', 'Save Boost'), remove = el('button', 'Remove');
    save.className = 'primary';
    footer.append(remove, cancel, save);
    main.append(header, body, footer);
    dialog.append(main);
    shadow.append(el('style', style), dialog);
    const field = <T extends HTMLElement>(label: string, control: T) => {
      const row = el('label', label);
      control.setAttribute('aria-label', label);
      row.append(control);
      body.append(row);
      return control;
    };
    const choice = (label: string, choices: (string | number)[], suffix = '') => {
      const select = field(label, el('select'));
      for (const item of choices) {
        const option = el('option', item + suffix);
        option.value = String(item);
        select.append(option);
      }
      return select;
    };
    const check = (label: string) => {
      const toggle = field(label, el('input'));
      toggle.type = 'checkbox';
      return toggle;
    };
    const sites = choice('Site', [...new Set([site, ...[...list.keys()].sort()].filter(Boolean))]);
    const sample = el('article'), orb = el('i'), text = el('span', 'A quiet place to read.');
    sample.append(orb, text);
    body.append(sample);
    const tone = choice('Color', Object.keys(tones)), font = choice('Typeface', Object.keys(fonts)), size = choice('Page size', sizes, '%');
    const still = check('Reduce motion'), hide = check('Hide images'), enabled = check('Enable Boost');
    body.append(el('small', 'Applies to this exact site across Margin profiles on this device.'), error);
    const read = (): Boost => ({
      site: sites.value, tone: tone.value as Boost['tone'], font: font.value as Boost['font'], size: Number(size.value),
      still: still.checked, hideImages: hide.checked, enabled: enabled.checked,
    });
    function paint() {
      const b = enabled.checked ? read() : initialBoost(sites.value);
      sample.style.filter = tones[b.tone];
      text.style.fontFamily = fonts[b.font];
      text.style.fontSize = b.size + '%';
      orb.hidden = b.hideImages;
      remove.textContent = 'Remove';
      error.textContent = '';
    }
    function load() {
      const b = list.get(sites.value) ?? initialBoost(sites.value);
      tone.value = b.tone;
      font.value = b.font;
      size.value = String(b.size);
      still.checked = b.still;
      hide.checked = b.hideImages;
      enabled.checked = b.enabled;
      remove.hidden = !list.has(sites.value);
      paint();
    }
    const dismiss = () => {
      dialog.close();
      host.remove();
      close = null;
      rt.panelChanged();
    };
    async function commit(deleting: boolean) {
      const b = read(), next = saved();
      if (JSON.stringify(next.get(b.site)) !== JSON.stringify(list.get(b.site))) {
        error.textContent = 'This Boost changed in another window. Reopen it to see the latest version.';
        return;
      }
      if (deleting) next.delete(b.site); else next.set(b.site, b);
      if (next.size > 500) {
        error.textContent = 'Remove a Boost before adding another site.';
        return;
      }
      save.disabled = remove.disabled = true;
      const siteBoosts = [...next.values()].map(v => JSON.stringify(v));
      try {
        const result = await rt.host.send('updateSettings', { patch: { siteBoosts } });
        if (result?.ok === false || result?.error) throw new Error();
        if (host.isConnected) dismiss();
      } catch {
        error.textContent = 'Couldn’t save this Boost. Try again.';
        save.disabled = remove.disabled = false;
      }
    }
    body.onchange = e => e.target === sites ? load() : paint();
    if (sites.value) load();
    else {
      body.replaceChildren(el('p', 'Open a web page to create your first Boost.'));
      remove.hidden = save.hidden = true;
      cancel.textContent = 'Done';
    }
    save.onclick = () => void commit(false);
    remove.onclick = () => {
      if (remove.textContent === 'Remove Boost?') void commit(true);
      else remove.textContent = 'Remove Boost?';
    };
    close = dismiss;
    cancel.onclick = dismiss;
    dialog.onkeydown = e => e.stopPropagation();
    dialog.oncancel = e => { e.preventDefault(); dismiss(); };
    dialog.onclick = e => { if (e.target === dialog) dismiss(); };
    (container.nodeType === 9 ? doc.body : container).appendChild(host);
    dialog.showModal();
    rt.panelChanged();
    return true;
  }
  return {
    open, busy: () => !!close, destroy: () => close?.(),
    rect: () => close ? [0, 0, rt.win.innerWidth, rt.win.innerHeight] : null,
  };
}

// Arcadia supplies the rail and space for a list. Keep history, file names, rule
// controls and Easel data inside Margin, out of the theme's view model.
import { panelRoot } from '../panel-root.ts';
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';
import { normalizePattern } from '../../../../extension/shared/air-traffic.ts';
import { boosts } from '../../../../extension/shared/boosts.ts';
import { installActivity } from './activity.ts';
import { drawMark } from '../look-marks.ts';
import { arcadiaBuilt } from '../themes/packages.ts';
import { arranged } from '../own-layout.ts';

const style = `
:host{position:absolute;inset:0;display:flex;flex-direction:column;padding:10px 9px;gap:9px;
  color:var(--fg);font:400 14px/1.35 var(--own-font,-apple-system,system-ui,sans-serif);overflow:auto;overscroll-behavior:contain;
  --m-wash:color-mix(in srgb,currentColor 8%,transparent);--m-edge:color-mix(in srgb,currentColor 15%,transparent)}
*{box-sizing:border-box;min-width:0}
header,footer,form,section{display:flex;align-items:center;gap:6px}
header{padding:4px 6px;font-size:17px;font-weight:650;letter-spacing:-.4px;justify-content:space-between}
footer{border-top:1px solid var(--m-edge);padding-top:8px;flex-wrap:wrap}
input,button,select{margin:0;font:inherit;color:inherit;appearance:none;border:none;background:none;border-radius:9px;padding:8px}
input,select{background:var(--m-wash);width:100%;padding:9px 11px;user-select:text;-webkit-user-select:text}
input::placeholder{color:light-dark(color-mix(in srgb,currentColor 74%,transparent),color-mix(in srgb,currentColor 94%,transparent));opacity:1}
select{appearance:auto}form select{height:34px;border-radius:9px;background:var(--m-wash);font:inherit}
option{color:CanvasText;background:Canvas}
button{cursor:default;font-weight:500;flex:none}
button:hover{background:var(--m-wash)}button:active{background:var(--m-edge)}
button:disabled{opacity:.55}:focus-visible{outline:2px solid Highlight;outline-offset:-2px}
footer button,form button{background:var(--own-button,var(--m-wash));color:var(--own-on-button,inherit);border:var(--own-button-edge,none);border-radius:var(--own-button-r,9px);flex:1;font-size:13px;font-weight:580;white-space:nowrap}
footer button:hover,form button:hover{background:var(--m-edge)}
small,output{font-size:12px;opacity:.86;line-height:1.4;display:block}
output:empty{display:none}
form{flex-wrap:wrap}form select{flex:1.5}form button{--m-go:color-mix(in srgb,var(--accent) 90%,black);color:var(--own-on-main,white);background:var(--own-main,var(--m-go))}
@supports (color:oklch(from red l c h)){form button{--m-go:oklch(from color-mix(in srgb,var(--accent) 90%,black) min(l,.56) c h)}}
form button:hover{background:color-mix(in srgb,var(--own-main,var(--m-go)) 88%,black)}
main{overflow:auto;overscroll-behavior:contain;flex:1;min-height:90px}
section{padding:9px 5px;border-bottom:1px solid var(--m-wash);gap:4px}
section button{font-size:12px;padding:5px}
button[role=switch]{width:29px;border-radius:16px;background:var(--m-edge);padding:2px}
button[role=switch]:after{content:'';display:block;width:14px;height:14px;background:white;border-radius:50%;box-shadow:0 1px 3px #0003}
button[aria-checked=true]{background:var(--accent,Highlight)}
button[aria-checked=true]:after{margin-left:auto}
span{flex:1;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
strong{font-weight:570}
.item{display:flex;gap:11px;align-items:center;width:100%;text-align:left;padding:10px 9px}
.item small,section small{margin-top:2px;overflow:hidden;text-overflow:ellipsis}
.item i{display:grid;place-items:center;font-style:normal;width:32px;height:33px;border-radius:8px;background:var(--m-wash)}
svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
.empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:100%;padding:20px;text-align:center;text-wrap:balance}
.empty svg{width:42px;height:42px;margin-bottom:8px;opacity:.72}
.empty strong{font-size:17px;letter-spacing:-.3px}
.empty small{font-size:13px}
[hidden]{display:none!important}
`;

const symbols = {
  easels: 'M7 3H17Q21 3 21 7V17Q21 21 17 21H7Q3 21 3 17V7Q3 3 7 3M6 14c5-12 10-7 5-1s5 1 7-3',
  routing: 'M4 20v-5q0-3 3-3h7q3 0 3-3V3m-4 4 4-4 4 4M10 12h4q3 0 3 3v6m-4-4 4 4 4-4',
  boosts: 'M3 18L15 6L18 9L6 21Z M12 9L15 12M5 3V9M2 6H8M18 16V20M16 18H20',
};

export function installLibraryPanels(rt: Rt) {
  const { doc } = rt;
  // This instance participates in the Library's existing slide and hit region.
  // It must never block the swipe or reserve a full-window modal rectangle.
  const activity = installActivity(rt);
  let host: HTMLElement | undefined, current = '', version = '';
  let styles: readonly string[] | undefined;
  let update: (() => void) | undefined;
  function destroy() {
    activity.destroy();
    host?.remove();
    host = update = undefined;
    current = version = '';
    styles = undefined;
  }
  function afterRender(vm: ViewModel) {
    const { open, section } = vm.library;
    if (!open || !arcadiaBuilt(rt.themeInfo.id) || section === 'archive' || section === 'spaces') {
      if (host) destroy();
      return;
    }
    const state = rt.state;
    const saved = state?.settings?.siteBoosts;
    if (section === 'boosts' && section === current && host?.isConnected &&
        (styles === saved || (styles && saved && styles.length === saved.length && styles.every((s, i) => s === saved[i])))) return;
    const key = section === 'routing' ? JSON.stringify([state?.airTraffic, state?.spaces?.map(s => [s.id, s.name, s.emoji])])
      : String(state?.settings?.keepHistory !== false);
    if (current === section && host?.isConnected) {
      if (section !== 'boosts' && key === version) return;
      styles = saved;
      if (update) { version = key; update(); return; }
    }
    destroy();
    const slot = rt.view.rootElement()?.querySelector('.library .lib-main');
    if (!slot) return;
    current = section;
    styles = saved;
    version = key;
    const node = doc.createElement('div');
    node.dataset.libraryContent = section;
    host = node;
    slot.append(node);
    if (section === 'downloads' || section === 'media') {
      activity.open(section === 'downloads', node);
      return;
    }
    if (section !== 'easels' && section !== 'routing' && section !== 'boosts') return;
    const root = panelRoot(node, rt, 'library-panels', style);
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
      const child = doc.createElement(tag);
      child.textContent = text;
      return child;
    };
    const button = (label: string, run: () => void) => {
      const b = el('button', label);
      b.type = 'button';
      b.onclick = run;
      return b;
    };
    const icon = () => {
      const own = drawMark(doc, rt.themeInfo.marks, 'panel', section);
      if (own) return own;
      const ns = 'http://www.w3.org/2000/svg';
      const svg = doc.createElementNS(ns, 'svg'), path = doc.createElementNS(ns, 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      path.setAttribute('d', symbols[section]);
      svg.append(path);
      return svg;
    };
    const label = vm.library.sections.find(s => s.id === section)!.label;
    const heading = el('header'), search = el('input'), list = el('main'), footer = el('footer'), status = el('output');
    heading.append(el('span', label));
    search.type = 'search';
    search.placeholder = 'Search ' + label + '…';
    search.setAttribute('aria-label', 'Search ' + label);
    status.setAttribute('aria-live', 'polite');
    const form = section === 'routing' ? el('form') : null;
    root.append(...arranged(rt.theme?.own, 'library-panels', doc, { title: heading, form, search, list, status, foot: footer }));
    root.addEventListener('keydown', event => {
      const e = event as KeyboardEvent;
      e.stopPropagation();
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      if (search.value) { search.value = ''; filter(); }
      else rt.behaviors.ends.closeLibrary();
    });
    const empty = (title: string, text: string) => {
      const hint = el('div');
      hint.className = 'empty';
      hint.append(icon(), el('strong', title), el('small', text));
      list.replaceChildren(hint);
    };
    const item = (title: string, detail: string, action: () => void) => {
      const b = button('', action), text = el('span', title), mark = el('i');
      b.className = 'item';
      rt.view.help(b, title);
      mark.append(icon());
      text.append(el('small', detail));
      b.append(mark, text);
      list.append(b);
    };
    const none = el('p', 'No matches');
    function filter() {
      const query = search.value.trim().toLowerCase();
      let count = 0;
      none.remove();
      for (const row of list.children as HTMLCollectionOf<HTMLElement>) {
        row.hidden = !row.textContent?.toLowerCase().includes(query);
        if (!row.hidden) count++;
      }
      if (!count && query) list.append(none);
      search.hidden = !!list.querySelector('.empty') && !query;
    }
    search.oninput = filter;
    if (section === 'easels') {
      footer.append(button('Join…', () => rt.behaviors.easels.open(false, undefined, 'join')),
        button('+ New Easel', () => rt.behaviors.easels.open(true)));
      status.textContent = 'Loading…';
      let request = 0;
      update = async () => {
        const turn = ++request;
        const rows = await rt.host.send('easel.list', {}).catch(() => null);
        if (host !== node || turn !== request) return;
        status.textContent = '';
        if (!Array.isArray(rows)) { empty('Couldn’t load Easels', 'Reopen this section to try again.'); return; }
        list.replaceChildren();
        for (const row of rows) {
          item(row.title.trim() || 'Untitled Easel', row.count + (row.count === 1 ? ' item' : ' items') + ' · ' + new Date(row.updated).toLocaleDateString(),
            () => rt.behaviors.easels.open(false, undefined, { id: row.id }));
        }
        if (!rows.length) empty('Your first Easel', 'Collect notes, links and sketches as you browse.');
        filter();
      };
    } else if (section === 'boosts') {
      footer.append(button('Boost Gallery', () => rt.behaviors.boosts.open(true)),
        button('+ New Boost', () => rt.behaviors.boosts.open()));
      update = () => {
        list.replaceChildren();
        const saved = boosts(rt.state?.settings?.siteBoosts);
        for (const [site, rule] of saved) {
          item(site, rule.enabled ? rule.tone + ' · ' + rule.font + ' · ' + rule.size + '%' : 'Off',
            () => rt.behaviors.boosts.open(false, site));
        }
        if (!saved.size) empty('Site Boosts', 'Change a site’s colors, text and motion.');
        filter();
      };
    } else {
      const pattern = el('input'), destination = el('select');
      pattern.placeholder = 'example.com or *.example.com';
      pattern.setAttribute('aria-label', 'Link pattern');
      pattern.maxLength = 200;
      pattern.autocomplete = 'off';
      pattern.spellcheck = false;
      destination.setAttribute('aria-label', 'Destination space');
      const submit = el('button', 'Add rule');
      form!.append(pattern, destination, submit);
      footer.append(el('small', 'Links open in the first matching space. Rules apply from top to bottom.'));
      form!.onsubmit = async e => {
        e.preventDefault();
        const normalized = normalizePattern(pattern.value);
        if (!normalized) { status.textContent = 'Enter a domain, wildcard or domain with a path.'; return; }
        const rules = rt.state?.airTraffic ?? [];
        if (rules.some(r => r.pattern === normalized)) { status.textContent = 'Remove the existing rule for this pattern first.'; return; }
        if (rules.length >= 100) { status.textContent = 'Remove a rule before adding another.'; return; }
        if (submit.disabled || !destination.value) return;
        submit.disabled = true;
        const result = await rt.host.send('addAirTrafficRule', { pattern: normalized, spaceId: destination.value }).catch(() => null);
        submit.disabled = false;
        if (!result || result.error || result.ok === false) { status.textContent = 'Couldn’t add the rule.'; return; }
        pattern.value = '';
        status.textContent = '';
      };
      update = () => {
        const spaces = rt.state?.spaces ?? [], selected = destination.value || rt.vm?.space.id;
        destination.replaceChildren();
        for (const sp of spaces) {
          const option = el('option', [sp.emoji, sp.name].filter(Boolean).join(' '));
          option.value = sp.id;
          option.selected = sp.id === selected;
          destination.append(option);
        }
        const rules = [...(rt.state?.airTraffic ?? [])].sort((a,b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
        list.replaceChildren();
        for (const r of rules) {
          const row = el('section'), info = el('span', r.pattern);
          rt.view.help(info, r.pattern);
          info.append(el('small', spaces.find(s => s.id === r.spaceId)?.name ?? 'Missing space'));
          const toggle = button('', () => rt.dispatch('linkRules.toggle', r.id));
          toggle.setAttribute('role', 'switch');
          toggle.setAttribute('aria-checked', String(r.enabled !== false));
          toggle.setAttribute('aria-label', 'Route ' + r.pattern);
          const remove = button('×', () => {
            if (remove.textContent === 'Remove?') rt.dispatch('linkRules.remove', r.id);
            else { remove.focus(); remove.textContent = 'Remove?'; }
          });
          remove.setAttribute('aria-label', 'Remove ' + r.pattern);
          remove.onmousedown = e => e.preventDefault();
          remove.onblur = () => { remove.textContent = '×'; };
          row.append(info, toggle, remove);
          list.append(row);
        }
        if (!rules.length) empty('No rules yet', 'Choose a site and the space where its links belong.');
        filter();
      };
    }
    update();
  }
  return { afterRender, destroy, refresh: () => update?.() };
}
